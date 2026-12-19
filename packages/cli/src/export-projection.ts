import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { validationFailure, type ApprovedQuestion, type PublishedQuizPackage, type ValidationResult } from "@quiz/core";
import { validatePublishedPackage, validateReviewedPackage } from "@quiz/core/package-validation";
import { validateAuthoringEvidence } from "./authoring-validation.js";

interface ExportProjectionOptions {
  configPath?: string;
  previousPackage?: unknown;
}

function compareIds(left: { id: string }, right: { id: string }): number {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function versionedContent(document: PublishedQuizPackage) {
  const { schemaVersion, quiz, topic, engineeringProcesses, questions, sourceFiles, sourceSet } = document;
  const questionsById = new Map(questions.map((question) => [question.id, question]));
  const rootIds = new Set(sourceFiles.map(({ rootId }) => rootId));
  return {
    schemaVersion,
    quiz,
    topic,
    engineeringProcesses,
    questions: quiz.questionIds.map((id) => {
      const { review: _review, ...content } = questionsById.get(id)!;
      return content;
    }),
    sources: sourceFiles.map(({ gitCommit: _gitCommit, ...source }) => source).sort(compareIds),
    roots: sourceSet.roots.filter(({ id }) => rootIds.has(id)).map(({ id, path }) => ({ id, path })).sort(compareIds),
  };
}

/** Prepares a package for publication without changing the reviewed input or writing files. */
export async function prepareApprovedExport(
  input: unknown, { configPath, previousPackage }: ExportProjectionOptions = {},
): Promise<ValidationResult<PublishedQuizPackage>> {
  const reviewed = validateReviewedPackage(input);
  if (!reviewed.ok) return reviewed;

  const document = reviewed.value;
  const { schemaVersion, quiz, topic, engineeringProcesses, sourceFiles, sourceSet, generationRun, contentWorkflow } = document;
  const quizIssue = { record: "quiz", id: quiz.id } as const;
  const approved = new Map(document.questions
    .filter((question): question is ApprovedQuestion => question.review.status === "approved")
    .map((question) => [question.id, question]));
  if (approved.size === 0) {
    return validationFailure("export", [{ code: "export_no_approved_questions", ...quizIssue }]);
  }

  const evidence = await validateAuthoringEvidence(document, "reviewed", configPath);
  if (!evidence.ok) return evidence;

  const questions = quiz.questionIds.flatMap((id) => {
    const question = approved.get(id);
    if (!question) return [];
    const { status, reviewerName, reviewedAt, contentDigest } = question.review;
    return [{ ...question, review: { status, reviewerName, reviewedAt, contentDigest } }];
  });
  const linkedProcesses = engineeringProcesses.filter(({ id }) => id === quiz.engineeringProcessId);
  const citedIds = new Set([...questions, ...linkedProcesses].flatMap(({ sourceRefs }) =>
    sourceRefs.map(({ sourceFileId }) => sourceFileId)));
  const citedFiles = sourceFiles.filter(({ id }) => citedIds.has(id));
  const rootIds = new Set(citedFiles.map(({ rootId }) => rootId));
  const roots = sourceSet.roots.filter(({ id }) => rootIds.has(id)).map(({ id, path }) => ({ id, path }));
  const rootPaths = new Map(roots.map(({ id, path }) => [id, path]));
  const selectedPaths = [...new Set(citedFiles.map(({ rootId, path }) => join(rootPaths.get(rootId)!, path)))];

  const { additionalExtensions, maxFileBytes, maxFiles, maxTotalBytes } = sourceSet.collectionConfig;
  const projected = validatePublishedPackage({
    schemaVersion, topic, questions,
    quiz: {
      id: quiz.id, title: quiz.title, topicId: quiz.topicId, contentVersion: quiz.contentVersion,
      questionIds: questions.map(({ id }) => id),
      ...(quiz.engineeringProcessId !== undefined && { engineeringProcessId: quiz.engineeringProcessId }),
    },
    sourceSet: {
      id: sourceSet.id, roots, selectedPaths,
      collectionConfig: { additionalExtensions, maxFileBytes, maxFiles, maxTotalBytes },
    },
    sourceFiles: citedFiles,
    engineeringProcesses: linkedProcesses,
    contentWorkflow: { id: contentWorkflow.id, version: contentWorkflow.version, steps: contentWorkflow.steps },
    generationRun: {
      id: generationRun.id, contentWorkflowId: generationRun.contentWorkflowId,
      sourceSetId: generationRun.sourceSetId, topicId: generationRun.topicId,
      requestedQuestionCount: generationRun.requestedQuestionCount,
      instructionsVersion: generationRun.instructionsVersion, generatedAt: generationRun.generatedAt,
    },
  });
  if (!projected.ok) return projected;

  if (previousPackage !== undefined) {
    const previous = validatePublishedPackage(previousPackage);
    if (!previous.ok) return previous;
    if (previous.value.quiz.id !== quiz.id) {
      return validationFailure("export", [{ code: "export_previous_quiz_mismatch", ...quizIssue }]);
    }
    if (previous.value.quiz.contentVersion === quiz.contentVersion
      && !isDeepStrictEqual(versionedContent(previous.value), versionedContent(projected.value))) {
      return validationFailure("export", [{ code: "export_content_version_required", ...quizIssue }]);
    }
  }

  return { ok: true, value: structuredClone(projected.value) };
}
