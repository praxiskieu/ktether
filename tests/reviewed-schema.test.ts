import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { expect, test } from "vitest";
import draftSchema from "@quiz/core/schemas/draft.schema.json";
import reviewedSchema from "@quiz/core/schemas/reviewed.schema.json";
import { draftQuiz } from "./fixtures/draft-quiz.js";
import { reviewedQuiz, syntheticApproval } from "./fixtures/reviewed-quiz.js";

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv, ["date-time"]);
ajv.addSchema(draftSchema);
const validate = ajv.compile(reviewedSchema);

const [approved, rejected, draft] = reviewedQuiz.questions;

function withReview(review: unknown) {
  return { ...reviewedQuiz, questions: [{ ...approved, review }, rejected, draft] };
}

test("accepts all three review states and retains draft schema compatibility", () => {
  expect(validate(reviewedQuiz), ajv.errorsText(validate.errors)).toBe(true);
  expect(validate(draftQuiz), ajv.errorsText(validate.errors)).toBe(true);
  expect(validate(withReview({ ...syntheticApproval, note: "Synthetic fixture" }))).toBe(true);
  expect(ajv.validate(draftSchema, reviewedQuiz)).toBe(false);
});

test.each(["reviewerName", "reviewedAt", "contentDigest"] as const)(
  "requires %s for an approved question",
  (field) => {
    const { [field]: _missing, ...review } = syntheticApproval;

    expect(validate(withReview(review))).toBe(false);
  },
);

test.each([
  { reviewerName: "  " },
  { reviewedAt: "2026-02-30T01:02:03Z" },
  { reviewedAt: "2026-12-19T01:02:03" },
  { reviewedAt: "2026-12-19 01:02:03Z" },
  { reviewedAt: "2026-12-19T01:02:03+01:00" },
  { reviewedAt: "2026-12-19T01:02:03-00:00" },
  { contentDigest: "sha256:abc" },
  { contentDigest: `sha256:${"B".repeat(64)}` },
])("rejects invalid approval metadata: %j", (patch) => {
  expect(validate(withReview({ ...syntheticApproval, ...patch }))).toBe(false);
});

test("accepts a UTC timestamp with fractional seconds and an explicit zero offset", () => {
  expect(validate(withReview({ ...syntheticApproval, reviewedAt: "2026-12-19T01:02:03.125+00:00" }))).toBe(true);
});

test.each(["draft", "rejected"])("rejects retained approval fields on a %s review", (status) => {
  for (const field of ["reviewerName", "reviewedAt", "contentDigest"] as const) {
    expect(validate(withReview({ status, [field]: syntheticApproval[field] }))).toBe(false);
    expect(validate(withReview({ status, [field]: null }))).toBe(false);
  }
});

test("rejects approval of a question with unresolved evidence", () => {
  expect(validate({
    ...reviewedQuiz,
    questions: [approved, { ...rejected, review: syntheticApproval }, draft],
  })).toBe(false);
});

test("requires the underlying question structure for approval", () => {
  expect(validate({
    ...reviewedQuiz,
    questions: [{ ...approved, sourceRefs: [] }, rejected, draft],
  })).toBe(false);
});
