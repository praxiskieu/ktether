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
  const result = await prepareReviewCandidates(document, [questionId], decision, configPath, reviewer);
  return result.ok ? { ok: true, value: result.value[0]! } : result;
}

/** Prepares decisions from one verified snapshot of the cited source files. */
export async function prepareReviewCandidates(
  document: ReviewedQuizDocument,
  questionIds: readonly string[],
  decision: ReviewDecision,
  configPath?: string,
  reviewer?: string,
): Promise<ValidationResult<ReviewCandidate[]>> {
  const questionsById = new Map(document.questions.map((question) => [question.id, question]));
  const questions: ReviewedQuizDocument["questions"] = [];
  for (const id of questionIds) {
    const question = questionsById.get(id);
    if (!question) {
      return validationFailure("review", [{ code: "review_question_missing", record: "question", id }]);
    }
    if (decision === "approved" && question.evidenceGap !== undefined) {
      return validationFailure("review", [{
        code: "evidence_unresolved", record: "question", id, field: "evidenceGap",
      }]);
    }
    questions.push(question);
  }

  const owners: EvidenceOwner[] = questions.map(({ id, sourceRefs }) => ({ record: "question", id, sourceRefs }));
  const process = document.engineeringProcesses.find(({ id }) => id === document.quiz.engineeringProcessId);
  if (process) {
    const { id, sourceRefs } = process;
    owners.push({ record: "engineeringProcess", id, sourceRefs });
  }
  const cited = await resolveAuthoringEvidence(document, "review", owners, configPath);
  if (!cited.ok) return cited;

  const roots = new Map(document.sourceSet.roots.map(({ id, path }) => [id, path]));
  const sourceLines = new Map<string, string[]>();
  const questionEvidence = new Map<string, ReviewCandidate["evidence"]>();
  const processEvidence: ReviewCandidate["evidence"] = [];
  for (const { owner, source, range, bytes } of cited.value) {
    let lines = sourceLines.get(source.id);
    if (!lines) {
      // Preserve a BOM in the displayed evidence while keeping the verified line coordinates.
      lines = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes).split(/\r\n|\r|\n/);
      sourceLines.set(source.id, lines);
    }
    const evidence = {
      owner,
      sourceFileId: source.id,
      sourceVersion: source.version,
      path: join(roots.get(source.rootId)!, source.path),
      lines: lines.slice(range.lineStart - 1, range.lineEnd).map((text, offset) => ({
        number: range.lineStart + offset, text,
      })),
    };
    if (owner.record === "engineeringProcess") {
      processEvidence.push(evidence);
    } else {
      const entries = questionEvidence.get(owner.id) ?? [];
      entries.push(evidence);
      questionEvidence.set(owner.id, entries);
    }
  }

  const candidates: ReviewCandidate[] = [];
  for (const question of questions) {
    try {
      candidates.push({
        decision,
        ...(reviewer !== undefined && { reviewer }),
        currentStatus: question.review.status,
        candidateDigest: computeReviewedContentDigest(document, question.id),
        ...getReviewedContent(document, question.id),
        evidence: [...(questionEvidence.get(question.id) ?? []), ...processEvidence],
      });
    } catch {
      return validationFailure("review", [{ code: "review_candidate_invalid", record: "question", id: question.id }]);
    }
  }
  return { ok: true, value: candidates };
}

/** Escapes terminal controls and invisible direction changes while preserving the JSON values. */
function formatReviewJson(candidate: object): string {
  return JSON.stringify(candidate, null, 2).replace(/[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

export function formatReviewCandidate(candidate: ReviewCandidate): string {
  return formatReviewJson(candidate);
}

/** Stores shared evidence once so a large review stays readable. */
export function formatReviewBatch(quizId: string, inputRevision: string, candidates: readonly ReviewCandidate[]): string {
  const evidence: Array<Omit<ReviewCandidate["evidence"][number], "owner">> = [];
  const evidenceIds = new Map<string, number>();
  const excerptIds = new WeakMap<ReviewCandidate["evidence"][number], number>();
  const sources = new Map(candidates.flatMap(({ sources }) => sources.map((source) => [source.id, source] as const)));
  const questions = candidates.map((candidate) => ({
    question: candidate.question,
    candidateDigest: candidate.candidateDigest,
    citedEvidence: candidate.evidence.map((entry) => {
      const { owner, ...excerpt } = entry;
      const existing = excerptIds.get(entry);
      if (existing !== undefined) return { owner, excerpt: existing };
      const key = JSON.stringify(excerpt);
      let id = evidenceIds.get(key);
      if (id === undefined) {
        evidence.push(excerpt);
        id = evidence.length;
        evidenceIds.set(key, id);
      }
      excerptIds.set(entry, id);
      return { owner, excerpt: id };
    }),
  }));
  const [first] = candidates;
  return formatReviewJson({
    quizId,
    inputRevision,
    decision: first?.decision,
    reviewer: first?.reviewer,
    questionCount: questions.length,
    topic: first?.topic,
    engineeringProcess: first?.engineeringProcess,
    sourceFiles: [...sources.values()],
    questions,
    evidence: evidence.map((excerpt, index) => ({ id: index + 1, ...excerpt })),
  });
}
