import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import formats from "ajv-formats";
import draftSchema from "../schemas/draft.schema.json" with { type: "json" };
import publishedSchema from "../schemas/published.schema.json" with { type: "json" };
import reviewedSchema from "../schemas/reviewed.schema.json" with { type: "json" };
import { validateContentRelationships, type ContentRelationshipIssue } from "./content-relationships.js";
import type { PublishedQuizPackage } from "./published.js";
import { computeReviewedContentDigest } from "./review-digest.js";
import type { ReviewedQuizDocument } from "./reviewed.js";

interface ApprovalIntegrityIssue {
  code: "approval_content_changed";
  record: "question";
  id: string;
  field: "review.contentDigest";
}

export type PackageValidationIssue =
  | { code: "schema_invalid"; path: string; keyword: string }
  | ContentRelationshipIssue
  | ApprovalIntegrityIssue;

export type PackageValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: PackageValidationIssue[] };

const ajv = new Ajv2020({ strict: true, allErrors: true, ownProperties: true });
formats.default(ajv, ["date-time"]);
ajv.addSchema(draftSchema);
const validateReviewedSchema = ajv.compile<ReviewedQuizDocument>(reviewedSchema);
const validatePublishedSchema = ajv.compile<PublishedQuizPackage>(publishedSchema);

function approvalIssue(id: string): ApprovalIntegrityIssue {
  return { code: "approval_content_changed", record: "question", id, field: "review.contentDigest" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaIssue(error: ErrorObject, input: unknown): PackageValidationIssue {
  const path = error.keyword === "required"
    ? `${error.instancePath}/${error.params.missingProperty}`
    : error.instancePath;
  const match = /^\/questions\/(\d+)\/review\/contentDigest$/.exec(path);
  if (match && isRecord(input) && Array.isArray(input.questions)) {
    const question: unknown = input.questions[Number(match[1])];
    if (isRecord(question) && typeof question.id === "string" && isRecord(question.review)
      && question.review.status === "approved") {
      return approvalIssue(question.id);
    }
  }
  return { code: "schema_invalid", path, keyword: error.keyword };
}

function validatePackage<T extends ReviewedQuizDocument>(
  input: unknown,
  validateSchema: ValidateFunction<T>,
): PackageValidationResult<T> {
  if (!validateSchema(input)) {
    const issues = (validateSchema.errors ?? [])
      .filter((error) => error.keyword !== "if")
      .map((error) => schemaIssue(error, input));
    const uniqueIssues = new Map(issues.map((issue) => [JSON.stringify(issue), issue]));
    return { ok: false, issues: [...uniqueIssues.values()] };
  }

  const issues: PackageValidationIssue[] = validateContentRelationships(input);
  if (issues.length > 0) return { ok: false, issues };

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

  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: input };
}

/** Validates recorded relationships and existing approvals in a reviewed JSON document. */
export function validateReviewedPackage(input: unknown): PackageValidationResult<ReviewedQuizDocument> {
  return validatePackage(input, validateReviewedSchema);
}

/** Validates a published JSON package using only its recorded content. */
export function validatePublishedPackage(input: unknown): PackageValidationResult<PublishedQuizPackage> {
  return validatePackage(input, validatePublishedSchema);
}
