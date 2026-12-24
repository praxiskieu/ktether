import { execFile } from "node:child_process";
import { appendFile, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { checkPublishedSources, publishApprovedPackage } from "../packages/cli/src/index.js";
import { formatValidationErrors, validationFailure, type ReviewedQuizDocument, type ValidationResult } from "../packages/core/src/index.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";

const run = promisify(execFile);
const ktether = fileURLToPath(new URL("../bin/ktether", import.meta.url));
let fixture: string;
let configPath: string;
let policy: string;
let runbook: string;

beforeEach(async () => {
  fixture = await createRetryRunbookFixtures();
  configPath = join(fixture, "quiz.config.json");
  policy = join(fixture, "sources", "git", "retry-policy.json");
  runbook = join(fixture, "sources", "markdown", "retry-runbook.md");
});

afterEach(async () => {
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

function valueOf<T>(result: ValidationResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.value;
}

async function publish(prepare?: (document: ReviewedQuizDocument) => void) {
  const document: ReviewedQuizDocument = JSON.parse(
    await readFile(join(fixture, "drafts", "retry.reviewed.json"), "utf8"),
  );
  prepare?.(document);
  // Replace placeholder digests only for the synthetic test data.
  for (const question of document.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(document, question.id);
    }
  }
  return valueOf(await publishApprovedPackage(document, { configPath }));
}

test("reports all changed and missing files without consulting the current manifest or changing the package", async () => {
  const { package: published, packagePath } = await publish();
  const before = await readFile(packagePath);
  const snapshot = structuredClone(published);
  const manifest = join(fixture, "inputs", "source-manifest.json");
  await writeFile(manifest, "SYNTHETIC REPLACED MANIFEST");
  await appendFile(policy, Uint8Array.of(0xff));
  await rm(runbook);

  expect(await checkPublishedSources(published, configPath)).toEqual({
    ok: false,
    stage: "check-sources",
    issues: [
      { code: "source_content_changed", record: "sourceFile", id: "retry-policy", affectedQuestionIds: ["q-1", "q-2"] },
      { code: "source_missing", record: "sourceFile", id: "retry-runbook", affectedQuestionIds: ["q-1", "q-2"] },
    ],
  });
  expect(await readFile(packagePath)).toEqual(before);
  expect(await readFile(manifest, "utf8")).toBe("SYNTHETIC REPLACED MANIFEST");
  expect(published).toEqual(snapshot);
});

test("reports the exact dependent question through the CLI for a process-only evidence edit", async () => {
  const { package: published, packagePath } = await publish((document) => {
    document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
  });
  const [question] = published.questions;
  expect(published.questions.map(({ id }) => id)).toEqual(["q-1"]);
  expect(question!.sourceRefs.map(({ sourceFileId }) => sourceFileId)).not.toContain("retry-runbook");
  expect(published.engineeringProcesses[0]!.sourceRefs.map(({ sourceFileId }) => sourceFileId)).toContain("retry-runbook");
  const previous = await readFile(packagePath);
  const marker = "SYNTHETIC-PROCESS-EVIDENCE-EDIT";
  await appendFile(runbook, `\n${marker}\n`);

  expect(await checkPublishedSources(published, configPath)).toMatchObject({
    ok: false, issues: [{ code: "source_content_changed", id: "retry-runbook", affectedQuestionIds: ["q-1"] }],
  });
  const expected = "[check-sources] source_content_changed (sourceFile retry-runbook, affected question IDs q-1)";
  const outcome = await run(ktether, ["check-sources", "--input", packagePath, "--config", configPath])
    .catch((error: unknown) => error);
  expect(outcome).toMatchObject({ code: 1, stdout: "", stderr: expect.stringContaining(expected) });
  expect(outcome).not.toMatchObject({ stderr: expect.stringContaining(marker) });
  expect(outcome).not.toMatchObject({ stderr: expect.stringContaining(fixture) });
  expect(await readFile(packagePath)).toEqual(previous);
});

test("treats a symlink replacement as unreadable and continues checking the other file", async () => {
  const { package: published } = await publish();
  const target = join(fixture, "SYNTHETIC-UNSELECTED.md");
  await writeFile(target, "Synthetic unrelated text");
  await rm(runbook);
  await symlink(target, runbook);
  await appendFile(policy, "\n");

  const result = await checkPublishedSources(published, configPath);
  expect(result).toMatchObject({
    ok: false, issues: [
      { code: "source_content_changed", id: "retry-policy" },
      { code: "source_unreadable", id: "retry-runbook", affectedQuestionIds: ["q-1", "q-2"] },
    ],
  });
  if (!result.ok) expect(formatValidationErrors(result)).not.toContain(fixture);
  expect(await readFile(target, "utf8")).toBe("Synthetic unrelated text");
});

test("ignores a new Git commit when the recorded source bytes are unchanged", async () => {
  const { package: published, packagePath } = await publish();
  const before = await readFile(packagePath);
  await run("git", [
    "-c", "user.name=Synthetic Reviewer", "-c", "user.email=reviewer@example.invalid",
    "-c", "commit.gpgSign=false", "commit", "--quiet", "--allow-empty", "-m", "Synthetic commit",
  ], { cwd: join(fixture, "sources", "git") });

  expect(await checkPublishedSources(published, configPath)).toEqual({ ok: true, value: undefined });
  expect(await readFile(packagePath)).toEqual(before);
});

test("refuses sources removed from the operator's selection and rejects invalid published input", async () => {
  const { package: published } = await publish();
  const config = JSON.parse(await readFile(configPath, "utf8"));
  config.selectedPaths = config.selectedPaths.filter(({ rootId }: { rootId: string }) => rootId !== "runbook-folder");
  await writeFile(configPath, JSON.stringify(config));

  expect(await checkPublishedSources(published, configPath)).toMatchObject({
    ok: false, issues: [{ code: "source_unreadable", id: "retry-runbook", affectedQuestionIds: ["q-1", "q-2"] }],
  });
  published.questions[0]!.prompt = "Synthetic tampered publication";
  expect(await checkPublishedSources(published, configPath)).toMatchObject({
    ok: false, stage: "published", issues: [{ code: "approval_content_changed", id: "q-1" }],
  });
});

test("redacts private identifiers in both the source and its affected questions", () => {
  const result = validationFailure("check-sources", [{
    code: "source_missing", record: "sourceFile", id: "source-secret",
    affectedQuestionIds: ["q-1", "question-secret"],
  }]);
  expect(formatValidationErrors(result)).toContain("sourceFile [redacted], affected question IDs q-1, [redacted]");
});
