import { appendFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createRetryRunbookFixtures } from "../examples/retry-runbook/create-fixtures.mjs";
import { prepareApprovedExport } from "../packages/cli/src/index.js";
import type { ReviewedQuizDocument, ValidationResult } from "../packages/core/src/index.js";
import { validatePublishedPackage } from "../packages/core/src/package-validation.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";

let fixture: string;
let configPath: string;

beforeEach(async () => {
  fixture = await createRetryRunbookFixtures();
  configPath = join(fixture, "quiz.config.json");
});

afterEach(async () => {
  if (fixture) await rm(fixture, { recursive: true, force: true });
});

function valueOf<T>(result: ValidationResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.value;
}

function sealSyntheticApprovals(document: ReviewedQuizDocument): void {
  for (const question of document.questions) {
    if (question.review.status === "approved") {
      question.review.contentDigest = computeReviewedContentDigest(document, question.id);
    }
  }
}

async function reviewed(): Promise<ReviewedQuizDocument> {
  const document: ReviewedQuizDocument = JSON.parse(
    await readFile(join(fixture, "drafts", "retry.reviewed.json"), "utf8"),
  );
  sealSyntheticApprovals(document);
  return document;
}

test("projects approved content, strips unused evidence, and leaves the input and published file unchanged", async () => {
  const document = await reviewed();
  delete document.quiz.engineeringProcessId;
  document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
  sealSyntheticApprovals(document);
  const original = structuredClone(document);
  const output = join(fixture, "published", "retry.json");
  const before = await readFile(output);

  const pack = valueOf(await prepareApprovedExport(document, { configPath }));

  expect(pack.questions).toEqual([document.questions[0]]);
  expect(pack.quiz.questionIds).toEqual(["q-1"]);
  expect(pack.engineeringProcesses).toEqual([]);
  expect(pack.sourceFiles).toEqual([document.sourceFiles[0]]);
  expect(pack.sourceSet.roots).toEqual([document.sourceSet.roots[0]]);
  expect(pack.sourceSet.selectedPaths).toEqual([join(fixture, "sources", "git", "retry-policy.json")]);
  expect(validatePublishedPackage(pack).ok).toBe(true);
  expect(await readFile(output)).toEqual(before);
  expect(document).toEqual(original);
  pack.questions[0].prompt = "Synthetic detached edit";
  expect(document).toEqual(original);
});

test("keeps evidence cited only by a linked process and uses the quiz's question order", async () => {
  const document = await reviewed();
  document.quiz.questionIds = ["q-2", "q-4", "q-1", "q-3"];
  const ordered = valueOf(await prepareApprovedExport(document, { configPath }));
  expect(ordered.quiz.questionIds).toEqual(["q-2", "q-1"]);
  expect(ordered.questions.map(({ id }) => id)).toEqual(["q-2", "q-1"]);

  document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
  const one = valueOf(await prepareApprovedExport(document, { configPath }));
  expect(one.quiz.questionIds).toEqual(["q-1"]);
  expect(one.engineeringProcesses).toEqual(document.engineeringProcesses);
  expect(one.sourceFiles.map(({ id }) => id)).toEqual(["retry-policy", "retry-runbook"]);
});

test("rejects empty exports and invalid approval digests", async () => {
  const document = await reviewed();
  const question = document.questions[0]!;
  question.prompt = "Synthetic changed wording";
  expect(await prepareApprovedExport(document, { configPath })).toMatchObject({
    ok: false, stage: "reviewed", issues: [{ code: "approval_content_changed", id: "q-1" }],
  });

  for (const item of document.questions) item.review = { status: "draft" };
  expect(await prepareApprovedExport(document, { configPath })).toMatchObject({
    ok: false, stage: "export", issues: [{ code: "export_no_approved_questions", id: "retry-quiz" }],
  });
});

test("rejects stale evidence even when recorded approval digests still match", async () => {
  const document = await reviewed();
  document.questions.find(({ id }) => id === "q-2")!.review = { status: "draft" };
  await appendFile(join(fixture, "sources", "markdown", "retry-runbook.md"), "\nSynthetic source edit.\n");

  expect(await prepareApprovedExport(document, { configPath })).toMatchObject({
    ok: false,
    issues: [{ code: "evidence_source_changed", record: "engineeringProcess", relatedId: "retry-runbook" }],
  });
});

test("allows an unchanged quiz version after review and provenance metadata changes", async () => {
  const document = await reviewed();
  const previousPackage = valueOf(await prepareApprovedExport(document, { configPath }));
  const question = document.questions[0]!;
  if (question.review.status !== "approved") throw new Error("Expected a synthetic approval.");
  question.review.reviewerName = "Another synthetic reviewer";
  question.review.reviewedAt = "2026-01-02T00:00:00Z";
  document.generationRun.generatedAt = "2026-01-02T00:00:00Z";
  const policy = document.sourceFiles.find(({ id }) => id === "retry-policy")!;
  if (policy.kind !== "git") throw new Error("Expected the synthetic Git policy.");
  policy.gitCommit = "a".repeat(40);
  sealSyntheticApprovals(document);
  document.sourceFiles.reverse();
  document.sourceSet.roots.reverse();

  expect(await prepareApprovedExport(document, { configPath, previousPackage })).toMatchObject({ ok: true });
});

test("requires a new content version for edited content and changed quiz membership", async () => {
  const document = await reviewed();
  const previousPackage = valueOf(await prepareApprovedExport(document, { configPath }));
  document.questions[0]!.prompt = "Synthetic changed wording";
  sealSyntheticApprovals(document);

  const issue = { ok: false, stage: "export", issues: [{ code: "export_content_version_required", id: "retry-quiz" }] };
  expect(await prepareApprovedExport(document, { configPath, previousPackage })).toMatchObject(issue);

  document.questions[0]!.review = { status: "rejected" };
  expect(await prepareApprovedExport(document, { configPath, previousPackage })).toMatchObject(issue);

  document.quiz.contentVersion = "2";
  const updated = valueOf(await prepareApprovedExport(document, { configPath, previousPackage }));
  expect(updated.quiz).toMatchObject({ contentVersion: "2", questionIds: ["q-2"] });
});

test("requires a valid previous package for the same quiz", async () => {
  const document = await reviewed();
  const previousPackage = valueOf(await prepareApprovedExport(document, { configPath }));
  expect(await prepareApprovedExport(document, { configPath, previousPackage: {} })).toMatchObject({
    ok: false, stage: "published", issues: expect.arrayContaining([expect.objectContaining({ code: "schema_invalid" })]),
  });

  previousPackage.quiz.id = "other-quiz";
  for (const question of previousPackage.questions) {
    question.quizId = previousPackage.quiz.id;
    question.review.contentDigest = computeReviewedContentDigest(previousPackage, question.id);
  }
  expect(await prepareApprovedExport(document, { configPath, previousPackage })).toMatchObject({
    ok: false, stage: "export", issues: [{ code: "export_previous_quiz_mismatch", id: "retry-quiz" }],
  });
});
