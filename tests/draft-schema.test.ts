import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, test } from "vitest";
import draftSchema from "@quiz/core/schemas/draft.schema.json";
import { draftQuiz } from "./fixtures/draft-quiz.js";

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv, ["date-time"]);
const validate = ajv.compile(draftSchema);

test("accepts both question types and compatible optional fields", () => {
  const input = JSON.parse(JSON.stringify({
    ...draftQuiz,
    displayLabel: "Training",
    questions: draftQuiz.questions.map((question) => ({
      ...question,
      tags: ["retries"],
      review: { ...question.review, note: "Pending review" },
    })),
  }));

  expect(validate(input), ajv.errorsText(validate.errors)).toBe(true);
});

test("accepts unresolved evidence with or without candidate references for both question types", () => {
  const input = {
    ...draftQuiz,
    questions: draftQuiz.questions.map((question, index) => ({
      ...question,
      correctChoiceIds: [],
      explanation: null,
      evidenceGap: "Confirm which source describes the current retry procedure.",
      sourceRefs: index === 0 ? [] : question.sourceRefs,
    })),
  };

  expect(validate(input), ajv.errorsText(validate.errors)).toBe(true);
});

test("requires the top-level and question structure", () => {
  const { generationRun: _generationRun, ...missingGenerationRun } = draftQuiz;
  const { explanation: _explanation, ...missingExplanation } = draftQuiz.questions[0]!;

  expect(validate(missingGenerationRun)).toBe(false);
  expect(validate({ ...draftQuiz, questions: [missingExplanation] })).toBe(false);
  expect(validate({ ...draftQuiz, schemaVersion: "2" })).toBe(false);
});

test.each([
  { correctChoiceIds: [] },
  { correctChoiceIds: ["a", "b"] },
  { type: "multiple_answer", correctChoiceIds: ["a"] },
  { type: "multiple_answer", correctChoiceIds: ["a", "a"] },
  { evidenceGap: "Check the runbook." },
  { evidenceGap: "  ", correctChoiceIds: [], explanation: null },
  { sourceRefs: [] },
  { review: { status: "approved" } },
  { review: { status: "rejected" } },
  { review: { status: "draft", reviewedAt: null } },
  { review: { status: "draft", reviewerName: null } },
  { review: { status: "draft", contentDigest: null } },
])("rejects an invalid question field combination: %j", (patch) => {
  expect(validate({
    ...draftQuiz,
    questions: [{ ...draftQuiz.questions[0], ...patch }, draftQuiz.questions[1]],
  })).toBe(false);
});

test("rejects approval status even when the unresolved evidence fields are valid", () => {
  expect(validate({
    ...draftQuiz,
    questions: [{
      ...draftQuiz.questions[0],
      correctChoiceIds: [],
      explanation: null,
      evidenceGap: "Confirm the source.",
      sourceRefs: [],
      review: { status: "approved" },
    }, draftQuiz.questions[1]],
  })).toBe(false);
});

test("requires a full line range when either endpoint is present, even with a heading", () => {
  const question = draftQuiz.questions[0]!;
  expect(validate({
    ...draftQuiz,
    questions: [{
      ...question,
      sourceRefs: [{ ...question.sourceRefs[0], lineStart: 2 }],
    }, draftQuiz.questions[1]],
  })).toBe(false);
});
