import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, test } from "vitest";
import draftSchema from "@quiz/core/schemas/draft.schema.json";
import publishedSchema from "@quiz/core/schemas/published.schema.json";
import reviewedSchema from "@quiz/core/schemas/reviewed.schema.json";
import { publishedQuiz } from "./fixtures/published-quiz.js";
import { reviewedQuiz } from "./fixtures/reviewed-quiz.js";

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv, ["date-time"]);
ajv.addSchema(draftSchema);
ajv.addSchema(reviewedSchema);
const validate = ajv.compile(publishedSchema);

test("accepts a version 1 package with both approved question types and recorded evidence", () => {
  const input = JSON.parse(JSON.stringify(publishedQuiz));
  expect(validate(input), ajv.errorsText(validate.errors)).toBe(true);
});

test("accepts a single approved question and compatible optional fields", () => {
  const [question] = publishedQuiz.questions;
  expect(validate({
    ...publishedQuiz,
    displayLabel: "Training",
    quiz: { ...publishedQuiz.quiz, questionIds: [question.id] },
    questions: [{ ...question, tags: ["retries"] }],
  }), ajv.errorsText(validate.errors)).toBe(true);
});

test.each(["2", 1])("reports the supported version when schemaVersion is %j", (schemaVersion) => {
  expect(validate({ ...publishedQuiz, schemaVersion })).toBe(false);
  expect(validate.errors).toContainEqual(expect.objectContaining({
    instancePath: "/schemaVersion",
    keyword: "const",
    params: { allowedValue: "1" },
  }));
});

test("requires a nonempty list of questions, question IDs, and cited sources", () => {
  expect(validate({ ...publishedQuiz, questions: [] })).toBe(false);
  expect(validate({ ...publishedQuiz, quiz: { ...publishedQuiz.quiz, questionIds: [] } })).toBe(false);
  expect(validate({ ...publishedQuiz, sourceFiles: [] })).toBe(false);
});

test("requires quiz IDs that can be exported and routed", () => {
  const withId = (id: string) => ({ ...publishedQuiz, quiz: { ...publishedQuiz.quiz, id } });
  expect(validate(withId("A".repeat(120))), ajv.errorsText(validate.errors)).toBe(true);
  for (const id of ["A".repeat(121), "-leading", "nested/path", "spaces here", "new-line\n"]) {
    expect(validate(withId(id))).toBe(false);
    expect(validate.errors).toContainEqual(expect.objectContaining({ instancePath: "/quiz/id" }));
  }
});

test.each(reviewedQuiz.questions.slice(1))("rejects a question with review state $review.status", (question) => {
  expect(validate({
    ...publishedQuiz,
    quiz: { ...publishedQuiz.quiz, questionIds: [publishedQuiz.questions[0].id, question.id] },
    questions: [publishedQuiz.questions[0], question],
  })).toBe(false);
  expect(validate.errors).toContainEqual(expect.objectContaining({
    instancePath: "/questions/1/review/status",
    keyword: "const",
    params: { allowedValue: "approved" },
  }));
});

test("requires approval metadata and rejects an evidence gap", () => {
  const [question, ...otherQuestions] = publishedQuiz.questions;
  const { reviewedAt: _reviewedAt, ...incompleteReview } = question.review;

  for (const invalid of [
    { ...question, review: incompleteReview },
    { ...question, evidenceGap: "Find evidence before approval." },
  ]) {
    expect(validate({ ...publishedQuiz, questions: [invalid, ...otherQuestions] })).toBe(false);
  }
});

test("requires source-root records, root IDs, and SHA-256 versions", () => {
  const [source] = publishedQuiz.sourceFiles;
  const { rootId: _rootId, ...missingRootId } = source;
  const [root] = publishedQuiz.sourceSet.roots;
  const [question, ...otherQuestions] = publishedQuiz.questions;

  for (const invalid of [
    { ...publishedQuiz, sourceSet: { ...publishedQuiz.sourceSet, roots: [{ id: root.id }] } },
    { ...publishedQuiz, sourceFiles: [missingRootId] },
    { ...publishedQuiz, sourceFiles: [{ ...source, version: "sha256:abc" }] },
    {
      ...publishedQuiz,
      questions: [{
        ...question,
        sourceRefs: [{ ...question.sourceRefs[0], sourceVersion: "sha256:abc" }],
      }, ...otherQuestions],
    },
  ]) {
    expect(validate(invalid)).toBe(false);
  }
});

test("requires generation, workflow, and quiz version metadata", () => {
  const { generationRun: _generationRun, ...missingGeneration } = publishedQuiz;
  const { contentWorkflow: _contentWorkflow, ...missingWorkflow } = publishedQuiz;
  const { contentVersion: _contentVersion, ...missingVersion } = publishedQuiz.quiz;

  expect(validate(missingGeneration)).toBe(false);
  expect(validate(missingWorkflow)).toBe(false);
  expect(validate({ ...publishedQuiz, quiz: missingVersion })).toBe(false);
});
