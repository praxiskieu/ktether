import { expect, test } from "vitest";
import { formatValidationErrors } from "../packages/core/src/index.js";
import { validatePackageJson } from "../packages/core/src/package-validation.js";
import { draftQuiz } from "./fixtures/draft-quiz.js";
import { publishedQuiz } from "./fixtures/published-quiz.js";

const dummySecret = "DUMMY-CREDENTIAL-example";

test.each(["draft", "reviewed", "published"] as const)("reports safe malformed JSON errors for %s", (stage) => {
  const result = validatePackageJson(`{"prompt": ${dummySecret}}`, stage);
  if (result.ok) throw new Error("Expected the parser to reject invalid JSON.");

  expect(result).toEqual({ ok: false, stage, issues: [{ code: "invalid_json" }] });
  expect(formatValidationErrors(result)).toBe(`[${stage}] invalid_json — Fix the JSON syntax and try again.`);
  expect(JSON.stringify(result)).not.toContain(dummySecret);
});

test("includes only the numeric location when the parser reports it", () => {
  const result = validatePackageJson(`{\n"prompt": "${dummySecret}",\n}`, "draft");
  if (result.ok) throw new Error("Expected a trailing comma to fail.");

  expect(result.issues).toEqual([{ code: "invalid_json", line: 3, column: 1 }]);
  expect(formatValidationErrors(result)).toContain("(line 3, column 1)");
  expect(formatValidationErrors(result)).not.toContain(dummySecret);
});

test("reports the question ID, missing source ID, and stage without including content fields", () => {
  const input = structuredClone(publishedQuiz);
  input.sourceFiles[0].path = `private/${dummySecret}.md`;
  input.questions[0].prompt = dummySecret;
  input.questions[0].choices[0].text = dummySecret;
  input.questions[0].sourceRefs[0].sourceFileId = "missing-source";
  const result = validatePackageJson(JSON.stringify(input), "published");
  if (result.ok) throw new Error("Expected the source reference to fail.");

  const message = formatValidationErrors(result);
  expect(message).toContain("[published] unknown_id (question q-1, sourceRefs.sourceFileId, related ID missing-source)");
  expect(message).not.toContain(dummySecret);
  expect(JSON.stringify(result)).not.toContain(dummySecret);
});

test("attaches the affected record ID to a schema error and omits the invalid field value", () => {
  const input = structuredClone(draftQuiz);
  const first = { ...input.questions[0], type: dummySecret };
  const result = validatePackageJson(JSON.stringify({ ...input, questions: [first, input.questions[1]] }), "draft");
  if (result.ok) throw new Error("Expected the question type to fail.");

  expect(result.issues).toContainEqual({
    code: "schema_invalid", path: "/questions/0/type", keyword: "enum", record: "question", id: "q-1",
  });
  expect(formatValidationErrors(result)).toContain("question q-1, /questions/0/type");
  expect(JSON.stringify(result)).not.toContain(dummySecret);
});

test("redacts credential-shaped and multiline IDs in structured errors and CLI output", () => {
  const input = structuredClone(publishedQuiz);
  const questionId = "q-1\nspoofed log entry";
  const credential = "ghp_FAKE_EXAMPLE_ONLY";
  input.questions[0].id = questionId;
  input.quiz.questionIds[0] = questionId;
  input.questions[0].sourceRefs[0].sourceFileId = credential;
  const result = validatePackageJson(JSON.stringify(input), "published");
  if (result.ok) throw new Error("Expected the source reference to fail.");

  expect(result.issues).toContainEqual({
    code: "unknown_id", record: "question", id: "[redacted]",
    field: "sourceRefs.sourceFileId", relatedId: "[redacted]",
  });
  for (const output of [JSON.stringify(result), formatValidationErrors(result)]) {
    expect(output).not.toContain("spoofed log entry");
    expect(output).not.toContain(credential);
  }
});

test("accepts a valid draft JSON document with unresolved evidence still in draft", () => {
  const [question, ...others] = draftQuiz.questions;
  const input = {
    ...draftQuiz,
    questions: [{
      ...question, correctChoiceIds: [], explanation: null, evidenceGap: "Unresolved evidence.", sourceRefs: [],
    }, ...others],
  };
  expect(validatePackageJson(JSON.stringify(input), "draft")).toEqual({ ok: true, value: input });
});
