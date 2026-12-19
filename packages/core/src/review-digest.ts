import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import type { SourceFile } from "./draft.js";
import type { ReviewedQuizDocument } from "./reviewed.js";

function requireRecord<T extends { id: string }>(records: readonly T[], id: string, label: string): T {
  const matches = records.filter((record) => record.id === id);
  const [record] = matches;
  if (matches.length !== 1 || !record) {
    throw new Error(`Cannot compute review digest: expected one matching ${label}.`);
  }
  return record;
}

/** Projects the exact content covered by a review digest from schema-validated JSON. */
export function getReviewedContent(document: ReviewedQuizDocument, questionId: string) {
  const question = requireRecord(document.questions, questionId, "question");
  const { engineeringProcessId } = document.quiz;
  const engineeringProcess = engineeringProcessId === undefined
    ? null
    : requireRecord(document.engineeringProcesses, engineeringProcessId, "engineering process");

  if (question.quizId !== document.quiz.id || document.quiz.topicId !== document.topic.id
    || (engineeringProcess && engineeringProcess.topicId !== document.topic.id)) {
    throw new Error("Cannot compute review digest: question, quiz, and topic links disagree.");
  }

  const references = [...question.sourceRefs, ...(engineeringProcess?.sourceRefs ?? [])];
  const citedIds = new Set(references.map((ref) => ref.sourceFileId));
  const sourcesById = new Map<string, SourceFile>();
  for (const source of document.sourceFiles) {
    if (!citedIds.has(source.id)) continue;
    if (sourcesById.has(source.id)) {
      throw new Error("Cannot compute review digest: a cited source ID is duplicated.");
    }
    sourcesById.set(source.id, source);
  }
  for (const ref of references) {
    const source = sourcesById.get(ref.sourceFileId);
    if (!source || source.version !== ref.sourceVersion) {
      throw new Error("Cannot compute review digest: a cited source or its recorded version does not match.");
    }
  }

  // Default string sort uses UTF-16 code units and does not depend on machine locale.
  const sources = [...sourcesById.keys()].sort().map((id) => sourcesById.get(id)!);
  const { review: _review, ...questionContent } = question;
  return { question: questionContent, topic: document.topic, engineeringProcess, sources };
}

/** Computes a candidate digest without changing the recorded review. */
export function computeReviewedContentDigest(document: ReviewedQuizDocument, questionId: string): string {
  const canonical = canonicalize(getReviewedContent(document, questionId));
  if (canonical === undefined) {
    throw new Error("Cannot compute review digest: expected a canonical JSON object.");
  }

  return `sha256:${createHash("sha256").update(canonical, "utf8").digest("hex")}`;
}
