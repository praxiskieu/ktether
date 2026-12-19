export interface SourceRoot {
  id: string;
  path: string;
}

export interface CollectionConfig {
  additionalExtensions: string[];
  maxFileBytes: 1048576;
  maxFiles: 200;
  maxTotalBytes: 20971520;
}

export interface SourceSet {
  id: string;
  selectedPaths: [string, ...string[]];
  roots: [SourceRoot, ...SourceRoot[]];
  collectionConfig: CollectionConfig;
}

interface SourceFileMetadata {
  id: string;
  sourceSetId: string;
  rootId: string;
  path: string;
  version: string;
}

export type SourceFile = SourceFileMetadata & (
  | { kind: "git"; gitCommit: string | null }
  | { kind: "markdown"; gitCommit?: string | null }
);

export type SourceReference = {
  sourceFileId: string;
  sourceVersion: string;
} & (
  | { heading: string; lineStart?: never; lineEnd?: never }
  | { heading?: string; lineStart: number; lineEnd: number }
);

export interface Topic {
  id: string;
  product: string;
  title: string;
  audience: string;
  learningGoal: string;
}

export interface EngineeringProcess {
  id: string;
  topicId: string;
  name: string;
  sourceRefs: [SourceReference, ...SourceReference[]];
}

export interface ContentWorkflow {
  id: string;
  version: string;
  steps: ["collect", "draft", "review", "validate", "publish-locally"];
}

export interface GenerationRun {
  id: string;
  contentWorkflowId: string;
  topicId: string;
  sourceSetId: string;
  requestedQuestionCount: number;
  instructionsVersion: string;
  generatedAt: string;
}

export interface Quiz {
  id: string;
  topicId: string;
  engineeringProcessId?: string;
  title: string;
  questionIds: string[];
  contentVersion: string;
}

export interface Choice {
  id: string;
  text: string;
}

export type QuestionType = "single_answer" | "multiple_answer";

export interface UnapprovedReview {
  status: "draft" | "rejected";
  reviewerName?: never;
  reviewedAt?: never;
  contentDigest?: never;
}

export interface DraftReview extends UnapprovedReview {
  status: "draft";
}

interface QuestionFields {
  id: string;
  quizId: string;
  prompt: string;
  choices: [Choice, Choice, ...Choice[]];
}

type SupportedAnswer = {
  explanation: string;
  sourceRefs: [SourceReference, ...SourceReference[]];
  evidenceGap?: never;
} & (
  | { type: "single_answer"; correctChoiceIds: [string] }
  | { type: "multiple_answer"; correctChoiceIds: [string, string, ...string[]] }
);

interface UnresolvedAnswer {
  type: QuestionType;
  evidenceGap: string;
  correctChoiceIds: [];
  explanation: null;
  sourceRefs: SourceReference[];
}

export type AnsweredQuestion = QuestionFields & SupportedAnswer;

export type Question = AnsweredQuestion | (QuestionFields & UnresolvedAnswer);

export type DraftQuestion = Question & { review: DraftReview };

export interface DraftQuizDocument {
  schemaVersion: "1";
  sourceSet: SourceSet;
  sourceFiles: SourceFile[];
  topic: Topic;
  engineeringProcesses: EngineeringProcess[];
  contentWorkflow: ContentWorkflow;
  generationRun: GenerationRun;
  quiz: Quiz;
  questions: DraftQuestion[];
}
