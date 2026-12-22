import { lstat, readFile, readdir, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { publishApprovedPackage } from "../packages/cli/src/index.js";
import type { ReviewedQuizDocument, ValidationResult } from "../packages/core/src/index.js";
import { validatePackageJson } from "../packages/core/src/package-validation.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  return { ...original, rename: vi.fn(original.rename), writeFile: vi.fn(original.writeFile) };
});

let fixture: string;
let configPath: string;
let destination: string;
let document: ReviewedQuizDocument;

beforeEach(async () => {
  fixture = await createRetryRunbookFixtures();
  configPath = join(fixture, "quiz.config.json");
  destination = join(fixture, "published", "retry-quiz.json");
  document = JSON.parse(await readFile(join(fixture, "drafts", "retry.reviewed.json"), "utf8"));
  sealSyntheticApprovals();
});

afterEach(async () => {
  vi.mocked(rename).mockReset();
  vi.mocked(writeFile).mockReset();
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

function sealSyntheticApprovals() {
  for (const question of document.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(document, question.id);
    }
  }
}

function valueOf<T>(result: ValidationResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.value;
}

async function publishInitial(): Promise<Buffer> {
  const initial = valueOf(await publishApprovedPackage(document, { configPath }));
  expect(initial.packagePath).toBe(destination);
  return readFile(destination);
}

function updateQuiz() {
  document.quiz.contentVersion = "2";
  document.questions[0]!.prompt = "Updated synthetic retry question";
  sealSyntheticApprovals();
}

test("publishes one validated file and atomically replaces it for a new content version", async () => {
  const before = await publishInitial();
  const original = await lstat(destination);
  const manifest = join(fixture, "inputs", "source-manifest.json");
  const manifestBefore = await readFile(manifest);

  updateQuiz();
  const updated = valueOf(await publishApprovedPackage(document, { configPath }));
  const after = await readFile(destination, "utf8");
  expect(after).not.toBe(before.toString());
  expect(valueOf(validatePackageJson(after, "published"))).toEqual(updated.package);
  expect(updated.package.quiz.contentVersion).toBe("2");
  expect((await lstat(destination)).ino).not.toBe(original.ino);
  expect(await readFile(manifest)).toEqual(manifestBefore);
  expect(await readdir(dirname(destination))).toEqual(["retry-quiz.json", "retry.json"]);
});

test("rejects stale approval, stale evidence, and changed content with an unchanged version", async () => {
  const before = await publishInitial();
  document.questions[0]!.prompt = "Changed synthetic wording";
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "approval_content_changed" }],
  });

  sealSyntheticApprovals();
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "export_content_version_required" }],
  });

  document.quiz.contentVersion = "2";
  const source = join(fixture, "sources", "markdown", "retry-runbook.md");
  await writeFile(source, "\nSynthetic edit after approval.\n", { flag: "a" });
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: expect.arrayContaining([expect.objectContaining({ code: "evidence_source_changed" })]),
  });
  expect(await readFile(destination)).toEqual(before);
});

test("a failed rename preserves the previous readable package and removes the hidden temporary directory", async () => {
  const before = await publishInitial();
  updateQuiz();

  const observed: string[] = [];
  let visibleAtRename: Buffer | undefined;
  let stagedAtRename: string | undefined;
  vi.mocked(rename).mockImplementationOnce(async (temporary, target) => {
    observed.push(String(temporary), String(target));
    visibleAtRename = await readFile(destination);
    stagedAtRename = await readFile(temporary, "utf8");
    throw Object.assign(new Error("Synthetic rename failure"), { code: "EIO" });
  });
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "export_write_failed" }],
  });
  expect(observed[1]).toBe(destination);
  expect(basename(dirname(observed[0]!))).toMatch(/^\.export-/);
  expect(extname(observed[0]!)).toBe(".tmp");
  expect(visibleAtRename).toEqual(before);
  expect(valueOf(validatePackageJson(stagedAtRename!, "published")).quiz.contentVersion).toBe("2");
  expect(await readFile(destination)).toEqual(before);
  expect(await readdir(dirname(destination))).toEqual(["retry-quiz.json", "retry.json"]);
});

test("revalidates the staged bytes and keeps the previous package when the temporary file is truncated", async () => {
  const before = await publishInitial();
  updateQuiz();
  const original = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  vi.mocked(writeFile).mockImplementationOnce((path, _data, options) => original.writeFile(path, "{", options));
  vi.mocked(rename).mockClear();

  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, stage: "published", issues: [{ code: "invalid_json" }],
  });
  expect(rename).not.toHaveBeenCalled();
  expect(await readFile(destination)).toEqual(before);
  expect(await readdir(dirname(destination))).toEqual(["retry-quiz.json", "retry.json"]);
});

test("rejects unsafe filenames, a separate output directory, and a symlink destination", async () => {
  const id = document.quiz.id;
  document.quiz.id = "../escaped";
  for (const question of document.questions) question.quizId = document.quiz.id;
  sealSyntheticApprovals();
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "export_unsafe_filename" }],
  });

  document.quiz.id = id;
  for (const question of document.questions) question.quizId = id;
  sealSyntheticApprovals();
  expect(await publishApprovedPackage(document, { configPath, out: join(fixture, "other") })).toMatchObject({
    ok: false, issues: [{ code: "export_output_outside_published" }],
  });
  await expect(lstat(join(fixture, "other"))).rejects.toMatchObject({ code: "ENOENT" });

  const target = join(fixture, "untouched.json");
  await writeFile(target, "Synthetic target");
  await symlink(target, destination);
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "export_destination_unsafe" }],
  });
  expect(await readFile(target, "utf8")).toBe("Synthetic target");
  expect((await lstat(destination)).isSymbolicLink()).toBe(true);
});

test("serializes competing publishes and leaves a valid destination", async () => {
  const competing = structuredClone(document);
  const question = competing.questions[0]!;
  question.prompt = "Competing synthetic wording at the same version";
  if (question.review.status !== "approved") throw new Error("Expected a synthetic approval.");
  question.review.contentDigest = computeReviewedContentDigest(competing, question.id);
  const outcomes = await Promise.all([
    publishApprovedPackage(document, { configPath }),
    publishApprovedPackage(competing, { configPath }),
  ]);
  const successes = outcomes.filter((outcome) => outcome.ok);
  expect(successes).toHaveLength(1);
  const failure = outcomes.find((outcome) => !outcome.ok);
  expect(failure?.issues[0]?.code).toMatch(/^export_(write_conflict|content_version_required)$/);
  expect(valueOf(validatePackageJson(await readFile(destination, "utf8"), "published")))
    .toEqual(successes[0]!.value.package);
  expect(await readdir(dirname(destination))).toEqual(["retry-quiz.json", "retry.json"]);
});

test("preserves a locked publication and allows a retry after operator recovery", async () => {
  const before = await publishInitial();
  const lock = join(dirname(destination), `.${basename(destination)}.export-lock`);
  await writeFile(lock, "", { flag: "wx" });
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({
    ok: false, issues: [{ code: "export_write_conflict" }],
  });
  expect((await lstat(lock)).isFile()).toBe(true);
  expect(await readFile(destination)).toEqual(before);

  await unlink(lock);
  expect(await publishApprovedPackage(document, { configPath })).toMatchObject({ ok: true });
  expect(await readFile(destination)).toEqual(before);
});
