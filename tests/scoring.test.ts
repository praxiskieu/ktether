import { expect, test } from "vitest";
import { isCorrectAnswer } from "../packages/core/src/index.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";

const [single, multiple] = publishedQuiz.questions;

test.each([
  [["a"], true],
  [["b"], false],
  [[], false],
  [["a", "b"], false],
] as const)("scores single-answer selection %j as %s", (selection, correct) => {
  expect(isCorrectAnswer(single, selection)).toBe(correct);
});

test.each([
  [["a", "b"], true],
  [["b", "a"], true],
  [[], false],
  [["a"], false],
  [["a", "c"], false],
  [["a", "b", "c"], false],
  [["a", "a"], false],
] as const)("scores multiple-answer selection %j as %s", (selection, correct) => {
  expect(isCorrectAnswer(multiple, selection)).toBe(correct);
});

test("scores an exact set with more than two correct choices", () => {
  const question = { type: "multiple_answer", correctChoiceIds: ["a", "b", "c"] } as const;
  expect(isCorrectAnswer(question, ["c", "a", "b"])).toBe(true);
  expect(isCorrectAnswer(question, ["c", "a", "unknown"])).toBe(false);
});

test("preserves both input arrays", () => {
  const correctChoiceIds = Object.freeze(["c", "a"]);
  const selectedChoiceIds = Object.freeze(["a", "c"]);
  expect(isCorrectAnswer({ type: "multiple_answer", correctChoiceIds }, selectedChoiceIds)).toBe(true);
  expect(correctChoiceIds).toEqual(["c", "a"]);
  expect(selectedChoiceIds).toEqual(["a", "c"]);
});
