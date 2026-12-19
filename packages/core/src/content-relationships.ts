import type { SourceFile, SourceReference } from "./draft.js";
import type { ReviewedQuizDocument } from "./reviewed.js";

type ContentRecord = "sourceRoot" | "sourceFile" | "generationRun" | "engineeringProcess" | "quiz" | "question";

export interface ContentRelationshipIssue {
  code: "duplicate_id" | "unknown_id" | "unlisted_question" | "cross_topic_process" | "source_version_mismatch";
  record: ContentRecord;
  id: string;
  field: string;
  relatedId?: string;
}

function indexRecords<T extends { id: string }>(
  records: readonly T[],
  record: ContentRecord,
  issues: ContentRelationshipIssue[],
): Map<string, T | null> {
  const index = new Map<string, T | null>();
  for (const entry of records) {
    if (index.has(entry.id)) {
      issues.push({ code: "duplicate_id", record, id: entry.id, field: "id" });
      index.set(entry.id, null);
    } else {
      index.set(entry.id, entry);
    }
  }
  return index;
}

function checkSourceReferences(
  owner: { record: "question" | "engineeringProcess"; id: string },
  references: readonly SourceReference[],
  sources: ReadonlyMap<string, SourceFile | null>,
  issues: ContentRelationshipIssue[],
): void {
  for (const ref of references) {
    const source = sources.get(ref.sourceFileId);
    if (source === undefined) {
      issues.push({
        ...owner, code: "unknown_id", field: "sourceRefs.sourceFileId", relatedId: ref.sourceFileId,
      });
    } else if (source && source.version !== ref.sourceVersion) {
      issues.push({
        ...owner, code: "source_version_mismatch", field: "sourceRefs.sourceVersion", relatedId: ref.sourceFileId,
      });
    }
  }
}

/** Checks relationships in a schema-validated draft, reviewed document, or published package. */
export function validateContentRelationships(document: ReviewedQuizDocument): ContentRelationshipIssue[] {
  const { sourceSet, sourceFiles, topic, engineeringProcesses, contentWorkflow, generationRun, quiz, questions } = document;
  const issues: ContentRelationshipIssue[] = [];
  const roots = indexRecords(sourceSet.roots, "sourceRoot", issues);
  const sources = indexRecords(sourceFiles, "sourceFile", issues);
  const processes = indexRecords(engineeringProcesses, "engineeringProcess", issues);
  const questionsById = indexRecords(questions, "question", issues);

  function checkLink(record: ContentRecord, id: string, field: string, relatedId: string, exists: boolean) {
    if (!exists) {
      issues.push({ code: "unknown_id", record, id, field, relatedId });
    }
  }

  for (const source of sourceFiles) {
    checkLink("sourceFile", source.id, "sourceSetId", source.sourceSetId, source.sourceSetId === sourceSet.id);
    checkLink("sourceFile", source.id, "rootId", source.rootId, roots.has(source.rootId));
  }

  checkLink("generationRun", generationRun.id, "sourceSetId", generationRun.sourceSetId,
    generationRun.sourceSetId === sourceSet.id);
  checkLink("generationRun", generationRun.id, "topicId", generationRun.topicId, generationRun.topicId === topic.id);
  checkLink("generationRun", generationRun.id, "contentWorkflowId", generationRun.contentWorkflowId,
    generationRun.contentWorkflowId === contentWorkflow.id);

  for (const process of engineeringProcesses) {
    checkLink("engineeringProcess", process.id, "topicId", process.topicId, process.topicId === topic.id);
    checkSourceReferences({ record: "engineeringProcess", id: process.id }, process.sourceRefs, sources, issues);
  }

  checkLink("quiz", quiz.id, "topicId", quiz.topicId, quiz.topicId === topic.id);
  if (quiz.engineeringProcessId !== undefined) {
    const process = processes.get(quiz.engineeringProcessId);
    checkLink("quiz", quiz.id, "engineeringProcessId", quiz.engineeringProcessId, process !== undefined);
    if (process && process.topicId !== quiz.topicId) {
      issues.push({
        code: "cross_topic_process", record: "quiz", id: quiz.id,
        field: "engineeringProcessId", relatedId: process.id,
      });
    }
  }

  const listedQuestionIds = new Set<string>();
  for (const questionId of quiz.questionIds) {
    if (listedQuestionIds.has(questionId)) {
      issues.push({ code: "duplicate_id", record: "quiz", id: quiz.id, field: "questionIds", relatedId: questionId });
    }
    listedQuestionIds.add(questionId);
    checkLink("quiz", quiz.id, "questionIds", questionId, questionsById.has(questionId));
  }

  for (const question of questions) {
    checkLink("question", question.id, "quizId", question.quizId, question.quizId === quiz.id);
    if (!listedQuestionIds.has(question.id)) {
      issues.push({
        code: "unlisted_question", record: "quiz", id: quiz.id, field: "questionIds", relatedId: question.id,
      });
    }

    const choices = new Set<string>();
    for (const choice of question.choices) {
      if (choices.has(choice.id)) {
        issues.push({ code: "duplicate_id", record: "question", id: question.id, field: "choices", relatedId: choice.id });
      }
      choices.add(choice.id);
    }
    for (const choiceId of question.correctChoiceIds) {
      checkLink("question", question.id, "correctChoiceIds", choiceId, choices.has(choiceId));
    }

    checkSourceReferences({ record: "question", id: question.id }, question.sourceRefs, sources, issues);
  }

  return issues;
}
