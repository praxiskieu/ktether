import { copyFile, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { formatValidationErrors, type PublishedQuizPackage } from "@quiz/core";
import { computeReviewedContentDigest } from "@quiz/core/review-digest";
import { afterEach, beforeEach, expect, test } from "vitest";
import { loadPublishedPackageIndex } from "../apps/server/src/published-package-index.js";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";

let fixture: string;
let published: string;

beforeEach(async () => {
  fixture = await createRetryRunbookFixtures();
  published = join(fixture, "published");
  const file = join(published, "retry.json");
  const synthetic: PublishedQuizPackage = JSON.parse(await readFile(file, "utf8"));
  // The example has placeholder digests for schema tests. Build valid synthetic approvals for these tests.
  for (const question of synthetic.questions) {
    question.review.contentDigest = computeReviewedContentDigest(synthetic, question.id);
  }
  await writeFile(file, JSON.stringify(synthetic));
});

afterEach(async () => {
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

test("indexes the approved package by its quiz ID after its original sources are removed", async () => {
  const packageFile = join(published, "retry.json");
  const expected: PublishedQuizPackage = JSON.parse(await readFile(packageFile, "utf8"));
  await rm(join(fixture, "sources"), { recursive: true });

  const index = await loadPublishedPackageIndex(published);
  expect(index.diagnostics).toEqual([]);
  expect([...index.packages]).toEqual([[expected.quiz.id, expected]]);
});

test("excludes every valid copy with the same ID and reports the collision once", async () => {
  for (const filename of ["second.json", "third.json"]) {
    await copyFile(join(published, "retry.json"), join(published, filename));
  }
  const index = await loadPublishedPackageIndex(published);
  expect(index.packages.size).toBe(0);
  expect(index.diagnostics.flatMap((failure) => failure.issues)).toEqual([
    { code: "published_quiz_duplicate", record: "quiz", id: "retry-quiz" },
  ]);
});

test("excludes packages whose quiz IDs exceed the detail route limit", async () => {
  const file = join(published, "retry.json");
  const document: PublishedQuizPackage = JSON.parse(await readFile(file, "utf8"));
  document.quiz.id = "A".repeat(121);
  for (const question of document.questions) question.quizId = document.quiz.id;
  await writeFile(file, JSON.stringify(document));

  const index = await loadPublishedPackageIndex(published);
  expect(index.packages.size).toBe(0);
  expect(index.diagnostics.flatMap(({ issues }) => issues)).toContainEqual(expect.objectContaining({
    code: "schema_invalid",
    path: "/quiz/id",
    keyword: "maxLength",
  }));
});

test("skips temporary and linked entries and reports invalid files without revealing private data", async () => {
  const source = join(published, "retry.json");
  const tempDirectory = join(published, ".export-synthetic");
  await mkdir(tempDirectory);
  await copyFile(source, join(tempDirectory, "hidden.json"));
  await copyFile(source, join(published, "package.tmp"));
  await copyFile(source, join(published, ".hidden.json"));
  await copyFile(source, join(fixture, "outside.json"));
  await symlink(join(fixture, "outside.json"), join(published, "escape.json"));
  await symlink(source, join(published, "alias.json"));
  await copyFile(join(fixture, "invalid", "draft-in-published.json"), join(published, "draft.json"));
  const edited: PublishedQuizPackage = JSON.parse(await readFile(source, "utf8"));
  edited.questions[0].prompt = "DUMMY-SECRET-BODY";
  await writeFile(join(published, "edited.json"), JSON.stringify(edited));
  await writeFile(join(published, "secret-do-not-log.json"), 'malformed "DUMMY-SECRET-BODY"');
  await writeFile(join(published, "encoding.json"), Uint8Array.of(0xff));

  const index = await loadPublishedPackageIndex(published);
  expect([...index.packages.keys()]).toEqual(["retry-quiz"]);
  const output = index.diagnostics.map(formatValidationErrors).join("\n");
  expect(output).toContain("published_file_unreadable (publishedFile escape.json)");
  expect(output).toContain("published_file_unreadable (publishedFile alias.json)");
  expect(output).toContain("published_file_unreadable (publishedFile encoding.json)");
  expect(output).toContain("published_file_invalid (publishedFile draft.json)");
  expect(output).toContain("approval_content_changed");
  expect(output).toContain("published_file_invalid (publishedFile [redacted])");
  expect(output).toContain("invalid_json");
  expect(output).not.toMatch(/DUMMY-SECRET-BODY|secret-do-not-log/);
  expect(output).not.toContain(fixture);
});

test("treats missing directories as empty and diagnoses unsafe directory paths", async () => {
  const link = join(fixture, "published-link");
  await symlink(published, link, "dir");

  const missing = await loadPublishedPackageIndex(join(fixture, "missing"));
  expect(missing).toEqual({ packages: new Map(), diagnostics: [] });

  for (const path of [`${link}/`, join(published, "retry.json")]) {
    const index = await loadPublishedPackageIndex(path);
    expect(index.packages.size).toBe(0);
    expect(index.diagnostics).toEqual([{
      ok: false,
      stage: "published",
      issues: [{ code: "published_directory_unreadable" }],
    }]);
  }
});
