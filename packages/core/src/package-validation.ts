import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import draftSchema from "../schemas/draft.schema.json" with { type: "json" };
import publishedSchema from "../schemas/published.schema.json" with { type: "json" };
import reviewedSchema from "../schemas/reviewed.schema.json" with { type: "json" };
import { validateContentRelationships } from "./content-relationships.js";
import type { DraftQuizDocument } from "./draft.js";
import type { PublishedQuizPackage } from "./published.js";
import { computeReviewedContentDigest } from "./review-digest.js";
import type { ReviewedQuizDocument } from "./reviewed.js";
import {
  validationFailure,
  type ValidationFailure,
  type ValidationIssue,
  type ValidationRecord,
  type ValidationStage,
} from "./validation-errors.js";

export type PackageValidationIssue = ValidationIssue;

export type PackageValidationResult<T> = { ok: true; value: T } | ValidationFailure;

const ajv = new Ajv2020({ strict: true, allErrors: true, ownProperties: true });
formats.default(ajv, ["date-time"]);
const validateDraftSchema = ajv.compile<DraftQuizDocument>(draftSchema);
const validateReviewedSchema = ajv.compile<ReviewedQuizDocument>(reviewedSchema);
const validatePublishedSchema = ajv.compile<PublishedQuizPackage>(publishedSchema);

const arrayRecords = new Map<string, ValidationRecord>([
  ["questions", "question"],
  ["sourceFiles", "sourceFile"],
  ["engineeringProcesses", "engineeringProcess"],
]);
const singletonRecords = new Map<string, ValidationRecord>([
  ["sourceSet", "sourceSet"],
  ["topic", "topic"],
  ["quiz", "quiz"],
  ["contentWorkflow", "contentWorkflow"],
  ["generationRun", "generationRun"],
]);

function approvalIssue(id: string): ValidationIssue {
  return { code: "approval_content_changed", record: "question", id, field: "review.contentDigest" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordAtPath(input: unknown, path: string) {
  if (!isRecord(input)) return;
  const [, section, index, rootIndex] = path.split("/");
  const sectionValue = input[section];
  let record = singletonRecords.get(section);
  let value = sectionValue;
  if (section === "sourceSet" && index === "roots" && isRecord(sectionValue) && Array.isArray(sectionValue.roots)) {
    record = "sourceRoot";
    value = sectionValue.roots[Number(rootIndex)];
  } else if (Array.isArray(sectionValue)) {
    record = arrayRecords.get(section);
    value = sectionValue[Number(index)];
  }
  if (record && isRecord(value) && typeof value.id === "string") {
    return { record, id: value.id, value };
  }
}

function schemaIssue(error: ErrorObject, input: unknown): ValidationIssue {
  const path = error.keyword === "required"
    ? `${error.instancePath}/${error.params.missingProperty}`
    : error.instancePath;
  const context = recordAtPath(input, path);
  if (context?.record === "question" && /^\/questions\/\d+\/review\/contentDigest$/.test(path)
    && isRecord(context.value.review) && context.value.review.status === "approved") {
    return approvalIssue(context.id);
  }
  return {
    code: "schema_invalid",
    path,
    keyword: error.keyword,
    ...(context && { record: context.record, id: context.id }),
  };
}

function validatePackage<T extends ReviewedQuizDocument>(
  input: unknown,
  stage: ValidationStage,
  validateSchema: ValidateFunction<T>,
): PackageValidationResult<T> {
  if (!validateSchema(input)) {
    const issues = (validateSchema.errors ?? [])
      .filter((error) => error.keyword !== "if")
      .map((error) => schemaIssue(error, input));
    const uniqueIssues = new Map(issues.map((issue) => [JSON.stringify(issue), issue]));
    return validationFailure(stage, [...uniqueIssues.values()]);
  }

  const issues: ValidationIssue[] = validateContentRelationships(input);
  if (issues.length > 0) return validationFailure(stage, issues);

  for (const question of input.questions) {
    if (question.review.status !== "approved") continue;
    let digest: string;
    try {
      digest = computeReviewedContentDigest(input, question.id);
    } catch {
      issues.push(approvalIssue(question.id));
      continue;
    }
    if (digest !== question.review.contentDigest) issues.push(approvalIssue(question.id));
  }

  return issues.length > 0 ? validationFailure(stage, issues) : { ok: true, value: input };
}

export function validateDraftPackage(input: unknown): PackageValidationResult<DraftQuizDocument> {
  return validatePackage(input, "draft", validateDraftSchema);
}

export function validateReviewedPackage(input: unknown): PackageValidationResult<ReviewedQuizDocument> {
  return validatePackage(input, "reviewed", validateReviewedSchema);
}

export function validatePublishedPackage(input: unknown): PackageValidationResult<PublishedQuizPackage> {
  return validatePackage(input, "published", validatePublishedSchema);
}

export function validatePackageJson(text: string, stage: "draft"): PackageValidationResult<DraftQuizDocument>;
export function validatePackageJson(text: string, stage: "reviewed"): PackageValidationResult<ReviewedQuizDocument>;
export function validatePackageJson(text: string, stage: "published"): PackageValidationResult<PublishedQuizPackage>;
export function validatePackageJson(text: string, stage: ValidationStage): PackageValidationResult<ReviewedQuizDocument>;
export function validatePackageJson(text: string, stage: ValidationStage): PackageValidationResult<ReviewedQuizDocument> {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch (error) {
    // V8 may include input text in the message. Retain only an optional numeric location.
    const location = error instanceof SyntaxError
      ? /\(line ([1-9]\d{0,8}) column ([1-9]\d{0,8})\)$/.exec(error.message)
      : null;
    const issue: ValidationIssue = location
      ? { code: "invalid_json", line: Number(location[1]), column: Number(location[2]) }
      : { code: "invalid_json" };
    return validationFailure(stage, [issue]);
  }

  switch (stage) {
    case "draft": return validateDraftPackage(input);
    case "reviewed": return validateReviewedPackage(input);
    case "published": return validatePublishedPackage(input);
  }
}
