import type { Quiz, SourceFile } from "./draft.js";
import type { ApprovedQuestion, ReviewedQuizDocument } from "./reviewed.js";

export interface QuizSummary {
  id: string;
  title: string;
  product: string;
  audience: string;
  learningGoal: string;
  contentVersion: string;
  questionCount: number;
}

export interface PublishedQuizPackage extends Omit<ReviewedQuizDocument, "sourceFiles" | "quiz" | "questions"> {
  sourceFiles: [SourceFile, ...SourceFile[]];
  quiz: Quiz & { questionIds: [string, ...string[]] };
  questions: [ApprovedQuestion, ...ApprovedQuestion[]];
}
