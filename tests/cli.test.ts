import { spawn } from "node:child_process";
import { appendFile, mkdtemp, open, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import type { DraftQuizDocument, ReviewedQuizDocument } from "../packages/core/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";
import { draftQuiz } from "./fixtures/draft-quiz.js";
import { reviewedQuiz } from "./fixtures/reviewed-quiz.js";

const commandPath = fileURLToPath(new URL("../bin/", import.meta.url));
const marker = "DUMMY-SECRET-CLI";
let directory: string;
let retryFixture: string;

beforeAll(async () => {
  directory = await mkdtemp(join(await realpath(tmpdir()), "quiz-cli-test-"));
  retryFixture = await createRetryRunbookFixtures();
  await writeFile(join(directory, "draft.json"), JSON.stringify(draftQuiz));
  await writeFile(join(directory, "reviewed.json"), JSON.stringify(reviewedQuiz));
  await writeFile(join(directory, "malformed.json"), `{"prompt": ${marker}}`);
  await writeFile(join(directory, "bad-utf8.json"), Uint8Array.of(0x80));
});

afterAll(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  if (retryFixture) await rm(retryFixture, { recursive: true, force: true });
});

async function runKtether(args: string[], cwd = directory) {
  const PATH = [commandPath, process.env.PATH].filter(Boolean).join(delimiter);
  const capture = await mkdtemp(join(directory, "capture-"));
  const stdoutPath = join(capture, "stdout");
  const stderrPath = join(capture, "stderr");
  const stdout = await open(stdoutPath, "w");
  const stderr = await open(stderrPath, "w");

  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn("ktether", args, { cwd, env: { ...process.env, PATH }, stdio: ["ignore", stdout.fd, stderr.fd] });
      child.once("error", reject);
      child.once("close", resolve);
    });
    return { code, stdout: await readFile(stdoutPath, "utf8"), stderr: await readFile(stderrPath, "utf8") };
  } finally {
    await Promise.all([stdout.close(), stderr.close()]);
  }
}

const publicCommands = ["collect", "stage", "validate", "review", "export", "check-sources", "backup", "restore"];

test("lists the commands and opens identical help through the quiz alias", async () => {
  const result = await runKtether(["--help"]);
  expect(result).toMatchObject({ code: 0, stderr: "" });
  for (const command of publicCommands) expect(result.stdout).toContain(command);
  await expect(runKtether(["quiz", "--help"])).resolves.toEqual(result);
  await expect(runKtether([])).resolves.toEqual(result);
});

test.each(publicCommands)("shows help for %s without opening a workspace", async (command) => {
  const result = await runKtether(["help", command]);
  expect(result).toMatchObject({ code: 0, stderr: "" });
  expect(result.stdout).toContain("usage: ktether " + command);
});

test("shows validation-specific help without requiring an input", async () => {
  const result = await runKtether(["validate", "-h"]);
  expect(result).toMatchObject({ code: 0, stderr: "" });
  expect(result.stdout).toMatch(/usage: ktether validate/);
  expect(result.stdout).toContain("--stage {draft,reviewed}");
  expect(result.stdout).toContain("--input FILE");
});

test("forwards validation options through ktether on PATH", async () => {
  const result = await runKtether(["validate", "--stage", "draft", "--input",
    join(retryFixture, "drafts", "handoff.draft.json"), "--config", join(retryFixture, "quiz.config.json")]);
  expect(result).toEqual({ code: 0, stdout: "[draft] Validation passed.\n", stderr: "" });
});

test("returns exit 0 for a reviewed document containing only draft questions", async () => {
  const result = await runKtether(["validate", "--stage", "reviewed", "--input", "draft.json"]);
  expect(result).toEqual({ code: 0, stdout: "[reviewed] Validation passed.\n", stderr: "" });
});

test("accepts equals signs and resolves input and the default config from the caller directory", async () => {
  const result = await runKtether(["validate", "--stage=draft", "--input=drafts/handoff.draft.json"], retryFixture);
  expect(result).toEqual({ code: 0, stdout: "[draft] Validation passed.\n", stderr: "" });
});

test.each([
  [marker],
  ["validate", "--stage", "unsupported", "--input", "draft.json"],
  ["validate", "--stage", "draft", "--input", "draft.json", `--${marker}`],
  ["validate", "--stage", "draft"],
  ["validate", "--stage", "draft", "--input"],
  ["validate", "--stage", "draft", "--input", ""],
  ["validate", "--stage", "draft", "--stage", "reviewed", "--input", "draft.json"],
  ["validate", "--stage", "draft", "--input", "draft.json", "extra"],
  ["validate", "--stage", "draft", "--input", "draft.json", "--config", ""],
  ["export", "--out", "published"],
  ["export", "--input", "draft.json", "--out", ""],
  ["check-sources", "--config", "quiz.config.json"],
  ["check-sources", "--input", "draft.json", "--config", ""],
  ["review", "--input", "draft.json", "--question", "q-1"],
  ["review", "--input", "draft.json", "--question", "q-1", "--decision", "draft"],
  ["review", "--input", "draft.json", "--question", "q-1", "--decision", "approved", "--reviewer", ""],
  ["review", "--input", "draft.json", "--question", "q-1", "--decision", "approved", "--apply"],
  ["review", "--input", "draft.json", "--all-drafts", "--question", "q-1", "--decision", "approved"],
  ["review", "--input", "draft.json", "--all-drafts", "--decision", "approved", "--reviewer", "Synthetic reviewer", "--apply"],
  ["review", "--input", "draft.json", "--question", "q-1", "--exclude", "q-2", "--decision", "approved"],
  ["review", "--input", "draft.json", "--all-drafts", "--decision", "rejected", "--exclude", "q-1", "--exclude", "q-1"],
])("ktether returns exit 2 for invalid arguments: %j", async (...args) => {
  const result = await runKtether(args);
  expect(result).toMatchObject({ code: 2, stdout: "" });
  expect(result.stderr).toContain("[cli] invalid_arguments");
  expect(result.stderr).not.toContain(marker);
});

test("writes a safe JSON diagnostic for invalid arguments", async () => {
  const result = await runKtether(["--json-logs", "collect", "--" + marker]);
  expect(result).toMatchObject({ code: 2, stdout: "" });
  expect(JSON.parse(result.stderr)).toMatchObject({ level: "error", stage: "cli", code: "invalid_arguments" });
  expect(result.stderr).not.toContain(marker);
});

test("writes a safe JSON diagnostic and status for malformed input", async () => {
  const result = await runKtether(["--json-logs", "validate", "--stage", "draft", "--input", "malformed.json"]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  const records = result.stderr.trim().split("\n").map((line) => JSON.parse(line));
  expect(records).toMatchObject([
    { level: "error", stage: "draft", code: "invalid_json" },
    { level: "error", event: "command_finished", command: "validate", exitCode: 1 },
  ]);
  expect(result.stderr).not.toContain(marker);
  expect(result.stderr).not.toContain(directory);
});

test("review requires an interactive terminal before displaying any candidate content", async () => {
  const result = await runKtether(["review", "--input", join(retryFixture, "drafts", "retry.draft.json"),
    "--question", "q-1", "--decision", "approved", "--config", join(retryFixture, "quiz.config.json")]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("[review] review_terminal_required");
  expect(result.stderr).not.toContain(retryFixture);
});

test("applying a named review still requires a terminal and leaves the draft unchanged", async () => {
  const input = join(retryFixture, "drafts", "retry.draft.json");
  const before = await readFile(input);
  const result = await runKtether(["review", "--input", input, "--question", "q-1", "--decision", "approved",
    "--reviewer", "Synthetic reviewer", "--apply", "--config", join(retryFixture, "quiz.config.json")]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("[review] review_terminal_required");
  expect(await readFile(input)).toEqual(before);
});

test("previews all eligible drafts in quiz order with explicit exclusions", async () => {
  const input = join(retryFixture, "drafts", "retry.draft.json");
  const config = join(retryFixture, "quiz.config.json");
  const before = await readFile(input);
  const args = ["--json-logs", "review", "--input", input, "--all-drafts", "--exclude", "q-3", "--exclude", "q-4",
    "--decision", "approved", "--reviewer", "Synthetic reviewer", "--config", config];
  const preview = await runKtether(args);
  expect(preview.code).toBe(0);
  expect(JSON.parse(preview.stderr)).toMatchObject({
    level: "info", event: "command_finished", command: "review", exitCode: 0,
  });
  expect(preview.stderr).not.toContain("q-1");
  expect(JSON.parse(preview.stdout)).toMatchObject({
    questionCount: 2,
    questions: [{ question: { id: "q-1" } }, { question: { id: "q-2" } }],
  });
  const previewPath = join(directory, "review-preview.json");
  await writeFile(previewPath, preview.stdout);
  const apply = await runKtether([...args, "--apply", "--from-preview", previewPath]);
  expect(apply).toMatchObject({ code: 1, stdout: "" });
  expect(apply.stderr).toContain("review_terminal_required");
  expect(await readFile(input)).toEqual(before);
});

test.each(["missing.json", "bad-utf8.json"])("returns exit 1 for unreadable input %s", async (input) => {
  const result = await runKtether(["validate", "--stage", "draft", "--input", input]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("[draft] input_unreadable");
  expect(result.stderr).not.toContain(directory);
});

test("returns exit 1 for malformed JSON without echoing its text", async () => {
  const result = await runKtether(["validate", "--stage", "draft", "--input", "malformed.json"]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("[draft] invalid_json");
  expect(result.stderr).not.toContain(marker);
});

test("returns exit 1 when a reviewed question has a mismatched approval digest", async () => {
  const result = await runKtether(["validate", "--stage", "reviewed", "--input", "reviewed.json"]);
  expect(result).toMatchObject({ code: 1, stdout: "" });
  expect(result.stderr).toContain("[reviewed] approval_content_changed (question q-1");
});

test("forwards collect config options and reports counts without source contents", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const result = await runKtether(["collect", "--config", join(fixture, "quiz.config.json")]);
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toMatch(/^\[collect\] Wrote source-manifest.json with 2 files, \d+ bytes, and 0 skipped entries\.\n$/);
    const written = JSON.parse(await readFile(join(fixture, "inputs", "source-manifest.json"), "utf8"));
    expect(written.sourceFiles).toHaveLength(2);
    expect(result.stdout).not.toContain(fixture);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("forwards stage config options and reports the run without paths or contents", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const config = join(fixture, "quiz.config.json");
    const collected = await runKtether(["quiz", "collect", "--config", config]);
    expect(collected.code).toBe(0);

    const result = await runKtether(["stage", "--config", config]);
    expect(result).toMatchObject({ code: 0, stderr: "" });
    expect(result.stdout).toMatch(/^\[stage\] Staged 2 files for run [a-f0-9-]{36}\.\n$/);
    expect(result.stdout).not.toContain(fixture);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("validates a manually edited retry draft with the v1 instructions and unresolved evidence", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const input = join(fixture, "drafts", "retry.manual.draft.json");
    const draft: DraftQuizDocument = JSON.parse(await readFile(join(fixture, "drafts", "retry.draft.json"), "utf8"));
    expect(draft.generationRun.instructionsVersion).toBe("1");
    const conflict = draft.questions.find(({ id }) => id === "q-3")!;
    expect(conflict).toMatchObject({
      correctChoiceIds: [], explanation: null, review: { status: "draft" },
    });
    conflict.evidenceGap = marker;
    await writeFile(input, JSON.stringify(draft));

    const result = await runKtether(["--json-logs", "validate", "--stage", "draft", "--input", input,
      "--config", join(fixture, "quiz.config.json")]);
    expect(result).toMatchObject({ code: 0, stdout: "[draft] Validation passed.\n" });
    const records = result.stderr.trim().split("\n").map((line) => JSON.parse(line));
    expect(records).toMatchObject([
      { level: "warning", stage: "draft", code: "evidence_unresolved", message: expect.stringContaining("question q-3") },
      { level: "warning", stage: "draft", code: "evidence_unresolved", message: expect.stringContaining("question q-4") },
      { level: "info", event: "command_finished", command: "validate", exitCode: 0 },
    ]);
    expect(result.stderr).not.toContain(marker);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

async function syntheticReviewed(fixture: string, prepare?: (document: ReviewedQuizDocument) => void) {
  const input = join(fixture, "drafts", "retry.reviewed.json");
  const document: ReviewedQuizDocument = JSON.parse(await readFile(input, "utf8"));
  prepare?.(document);
  // Replace placeholder digests only in this synthetic test fixture.
  for (const question of document.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(document, question.id);
    }
  }
  const text = JSON.stringify(document);
  await writeFile(input, text);
  return { input, text };
}

test("validates fresh approved sources and leaves drafts, approvals, and the manifest unchanged", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input, text } = await syntheticReviewed(fixture, (document) => {
      document.questions.find(({ id }) => id === "q-3")!.sourceRefs[0]!.lineEnd = 999;
    });
    const manifest = join(fixture, "inputs", "source-manifest.json");
    const before = await readFile(manifest);
    const result = await runKtether(["validate", "--stage", "reviewed", "--input", input,
      "--config", join(fixture, "quiz.config.json")]);
    expect(result).toEqual({ code: 0, stdout: "[reviewed] Validation passed.\n", stderr: "" });
    expect(await readFile(input, "utf8")).toBe(text);
    expect(await readFile(manifest)).toEqual(before);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("rejects changed evidence used only by the process linked to an approved question", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input, text } = await syntheticReviewed(fixture, (document) => {
      document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
    });
    await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), `\n${marker}\n`);

    const result = await runKtether(["validate", "--stage", "reviewed", "--input", input,
      "--config", join(fixture, "quiz.config.json")]);
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain("[reviewed] evidence_source_changed (engineeringProcess retry-process, sourceRefs, related ID retry-runbook)");
    expect(result.stderr).not.toContain(marker);
    expect(await readFile(input, "utf8")).toBe(text);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test.each(["missing", "symlink"] as const)("rejects a %s approved source without exposing paths", async (scenario) => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input } = await syntheticReviewed(fixture);
    const source = join(fixture, "sources", "git", "retry-policy.json");
    await rm(source);
    if (scenario === "symlink") await symlink(input, source);

    const result = await runKtether(["validate", "--stage", "reviewed", "--input", input,
      "--config", join(fixture, "quiz.config.json")]);
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain(scenario === "missing" ? "[reviewed] source_unreadable" : "[reviewed] source_symlink");
    expect(result.stderr).not.toContain(fixture);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("checks draft locations and rejects a package claiming a different source root", async () => {
  const input = join(retryFixture, "drafts", "handoff.draft.json");
  const draft: DraftQuizDocument = JSON.parse(await readFile(input, "utf8"));
  const edited = join(directory, "edited-handoff.json");
  draft.questions[0]!.sourceRefs[0]!.heading = marker;
  await writeFile(edited, JSON.stringify(draft));
  const args = ["validate", "--stage", "draft", "--input", edited,
    "--config", join(retryFixture, "quiz.config.json")];

  const location = await runKtether(args);
  expect(location).toMatchObject({ code: 1, stdout: "" });
  expect(location.stderr).toContain("[draft] evidence_heading_missing (question handoff-q-1, sourceRefs, related ID retry-runbook)");
  expect(location.stderr).not.toContain(marker);

  draft.sourceSet.roots.find(({ id }) => id === "runbook-folder")!.path = directory;
  await writeFile(edited, JSON.stringify(draft));
  const scope = await runKtether(args);
  expect(scope).toMatchObject({ code: 1, stdout: "" });
  expect(scope.stderr).toContain("[draft] evidence_source_mismatch (sourceFile retry-runbook)");
  expect(scope.stderr).not.toContain(directory);
});

test("reviewed validation reads only evidence used by approved questions and their linked process", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input } = await syntheticReviewed(fixture, (document) => {
      delete document.quiz.engineeringProcessId;
      document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
    });
    await rm(join(fixture, "sources", "markdown"), { recursive: true });

    const result = await runKtether(["validate", "--stage", "reviewed", "--input", input,
      "--config", join(fixture, "quiz.config.json")]);
    expect(result).toEqual({ code: 0, stdout: "[reviewed] Validation passed.\n", stderr: "" });
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("ktether export publishes the approved quiz without printing its contents", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input, text } = await syntheticReviewed(fixture);
    const out = join(fixture, "published");
    const result = await runKtether(["export", "--input", input,
      "--config", join(fixture, "quiz.config.json"), "--out", out]);
    expect(result).toEqual({
      code: 0,
      stdout: "[export] Published 2 approved question(s).\n[export] Back up the workspace now with ktether backup.\n",
      stderr: "",
    });
    const written = JSON.parse(await readFile(join(out, "retry-quiz.json"), "utf8"));
    expect(written.quiz.questionIds).toEqual(["q-1", "q-2"]);
    expect(await readFile(input, "utf8")).toBe(text);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});

test("ktether check-sources reports a fresh publication and exits 1 for stale evidence", async () => {
  const fixture = await createRetryRunbookFixtures();
  try {
    const { input } = await syntheticReviewed(fixture);
    const config = join(fixture, "quiz.config.json");
    const published = join(fixture, "published", "retry-quiz.json");
    const exported = await runKtether(["export", "--input", input, "--config", config]);
    expect(exported.code).toBe(0);

    const args = ["--input", published, "--config", config];
    const before = await runKtether(["check-source", ...args]);
    expect(before).toEqual({
      code: 0, stdout: "[check-sources] All cited source bytes match their recorded versions.\n", stderr: "",
    });
    const previous = await readFile(published);
    await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), `\n${marker}\n`);
    const result = await runKtether(["check-sources", ...args]);
    expect(result).toMatchObject({ code: 1, stdout: "" });
    expect(result.stderr).toContain("[check-sources] source_content_changed (sourceFile retry-runbook, affected question IDs q-1, q-2)");
    expect(result.stderr).not.toContain(marker);
    expect(result.stderr).not.toContain(fixture);
    expect(await readFile(published)).toEqual(previous);
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
