import { expect, test } from "vitest";
import { validatePublishedPackage, validateReviewedPackage } from "../packages/core/src/package-validation.js";
import type { PublishedQuizPackage } from "../packages/core/src/published.js";
import { computeReviewedContentDigest } from "../packages/core/src/review-digest.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";
import { reviewedQuiz } from "./fixtures/reviewed-quiz.js";

function syntheticPublishedPackage(): PublishedQuizPackage {
  const input = structuredClone(publishedQuiz);
  input.sourceSet.roots[0].path = "/synthetic/unavailable";
  // Synthetic test approvals exercise the verifier with known-good candidates.
  for (const question of input.questions) {
    question.review.contentDigest = computeReviewedContentDigest(input, question.id);
  }
  return input;
}

function changedApproval(id: string) {
  return {
    code: "approval_content_changed", record: "question", id, field: "review.contentDigest",
  };
}

test("validates a published package with unavailable source paths using its recorded JSON", () => {
  const input = syntheticPublishedPackage();
  const before = structuredClone(input);
  expect(validatePublishedPackage(input)).toEqual({ ok: true, value: input });
  expect(input).toEqual(before);
});

test("validates existing approvals in reviewed content and permits draft and rejected records", () => {
  const published = syntheticPublishedPackage();
  const input = {
    ...published,
    quiz: reviewedQuiz.quiz,
    questions: [published.questions[0], ...reviewedQuiz.questions.slice(1)],
  };
  expect(validateReviewedPackage(input)).toEqual({ ok: true, value: input });
  expect(validatePublishedPackage(input)).toMatchObject({ ok: false });
});

test("identifies missing and malformed approval digests at both stages", () => {
  const input = syntheticPublishedPackage();
  const [question, ...otherQuestions] = input.questions;
  const { contentDigest: _digest, ...missingDigest } = question.review;

  for (const review of [missingDigest, { ...question.review, contentDigest: "invalid" }]) {
    const broken = { ...input, questions: [{ ...question, review }, ...otherQuestions] };
    const expected = { ok: false, issues: [changedApproval(question.id)] };
    expect(validatePublishedPackage(broken)).toEqual({ ...expected, stage: "published" });
    expect(validateReviewedPackage(broken)).toEqual({ ...expected, stage: "reviewed" });
  }
});

test.each([
  ["prompt", (input: PublishedQuizPackage) => { input.questions[0].prompt = "Edited prompt"; }, ["q-1"]],
  ["answer", (input: PublishedQuizPackage) => { input.questions[0].correctChoiceIds = ["b"]; }, ["q-1"]],
  ["explanation", (input: PublishedQuizPackage) => { input.questions[0].explanation = "Edited explanation"; }, ["q-1"]],
  ["reference", (input: PublishedQuizPackage) => {
    const [ref] = input.questions[0].sourceRefs;
    input.questions[0].sourceRefs = [{ sourceFileId: ref.sourceFileId, sourceVersion: ref.sourceVersion, heading: "Changed" }];
  }, ["q-1"]],
  ["topic", (input: PublishedQuizPackage) => { input.topic.learningGoal = "Edited goal"; }, ["q-1", "q-2"]],
  ["process", (input: PublishedQuizPackage) => { input.engineeringProcesses[0]!.name = "Edited process"; }, ["q-1", "q-2"]],
  ["digest", (input: PublishedQuizPackage) => {
    input.questions[0].review.contentDigest = `sha256:${"0".repeat(64)}`;
  }, ["q-1"]],
] as const)("rejects a change to %s without rewriting approvals", (_field, edit, ids) => {
  const input = syntheticPublishedPackage();
  edit(input);
  const before = structuredClone(input);
  expect(validatePublishedPackage(input)).toEqual({
    ok: false,
    stage: "published",
    issues: ids.map(changedApproval),
  });
  expect(input).toEqual(before);
});

test("reports a single root type error for malformed input at both stages", () => {
  const expected = { ok: false, issues: [{ code: "schema_invalid", path: "", keyword: "type" }] };
  expect(validatePublishedPackage(null)).toEqual({ ...expected, stage: "published" });
  expect(validateReviewedPackage(null)).toEqual({ ...expected, stage: "reviewed" });
});

test("rejects invalid structure and relationships before comparing digests", () => {
  const input = syntheticPublishedPackage();
  expect(validatePublishedPackage({ ...input, schemaVersion: "2" })).toEqual({
    ok: false, stage: "published", issues: [{ code: "schema_invalid", path: "/schemaVersion", keyword: "const" }],
  });

  input.questions[0].correctChoiceIds = ["missing-choice"];
  expect(validatePublishedPackage(input)).toEqual({
    ok: false, stage: "published", issues: [{
      code: "unknown_id", record: "question", id: "q-1",
      field: "correctChoiceIds", relatedId: "missing-choice",
    }],
  });
});

test("fails closed when reviewed content cannot be canonicalized", () => {
  const input = syntheticPublishedPackage();
  input.questions[0].prompt = "\ud800";
  expect(validatePublishedPackage(input)).toEqual({ ok: false, stage: "published", issues: [changedApproval("q-1")] });
});
