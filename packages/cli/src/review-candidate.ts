import { join } from "node:path";
import {
  validationFailure, type ReviewedQuizDocument, type ValidationResult,
} from "@quiz/core";
import { computeReviewedContentDigest, getReviewedContent } from "@quiz/core/review-digest";
import { resolveAuthoringEvidence, type EvidenceOwner } from "./authoring-validation.js";

export type ReviewDecision = "approved" | "rejected";

export interface ReviewCandidate extends ReturnType<typeof getReviewedContent> {
  decision: ReviewDecision;
  reviewer?: string;
  currentStatus: ReviewedQuizDocument["questions"][number]["review"]["status"];
  candidateDigest: string;
  evidence: Array<{
    owner: Pick<EvidenceOwner, "record" | "id">;
    sourceFileId: string;
    sourceVersion: string;
    path: string;
    lines: Array<{ number: number; text: string }>;
  }>;
}

/** Prepares one candidate from package-validated input without recording a decision. */
export async function prepareReviewCandidate(
  document: ReviewedQuizDocument,
  questionId: string,
  decision: ReviewDecision,
  configPath?: string,
  reviewer?: string,
): Promise<ValidationResult<ReviewCandidate>> {
  const question = document.questions.find(({ id }) => id === questionId);
  if (!question) {
    return validationFailure("review", [{ code: "review_question_missing", record: "question", id: questionId }]);
  }
  if (decision === "approved" && question.evidenceGap !== undefined) {
    return validationFailure("review", [{
      code: "evidence_unresolved", record: "question", id: questionId, field: "evidenceGap",
    }]);
  }

  const content = getReviewedContent(document, questionId);
  const owners: EvidenceOwner[] = [{ record: "question", id: questionId, sourceRefs: question.sourceRefs }];
  if (content.engineeringProcess) {
    const { id, sourceRefs } = content.engineeringProcess;
    owners.push({ record: "engineeringProcess", id, sourceRefs });
  }
  const cited = await resolveAuthoringEvidence(document, "review", owners, configPath);
  if (!cited.ok) return cited;
  let candidateDigest: string;
  try {
    candidateDigest = computeReviewedContentDigest(document, questionId);
  } catch {
    return validationFailure("review", [{ code: "review_candidate_invalid", record: "question", id: questionId }]);
  }

  const roots = new Map(document.sourceSet.roots.map(({ id, path }) => [id, path]));
  const sourceLines = new Map<string, string[]>();
  const evidence = cited.value.map(({ owner, source, range, bytes }) => {
    let lines = sourceLines.get(source.id);
    if (!lines) {
      // Preserve a BOM in the displayed evidence while keeping the verified line coordinates.
      lines = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes).split(/\r\n|\r|\n/);
      sourceLines.set(source.id, lines);
    }
    return {
      owner,
      sourceFileId: source.id,
      sourceVersion: source.version,
      path: join(roots.get(source.rootId)!, source.path),
      lines: lines.slice(range.lineStart - 1, range.lineEnd).map((text, offset) => ({
        number: range.lineStart + offset, text,
      })),
    };
  });
  return {
    ok: true,
    value: {
      decision,
      ...(reviewer !== undefined && { reviewer }),
      currentStatus: question.review.status,
      candidateDigest,
      ...content,
      evidence,
    },
  };
}

/** Escapes terminal controls and invisible direction changes while preserving the JSON values. */
export function formatReviewCandidate(candidate: ReviewCandidate): string {
  return JSON.stringify(candidate, null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
