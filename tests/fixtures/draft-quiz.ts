import type { DraftQuizDocument, SourceReference } from "../../packages/core/src/index.js";

const sourceVersion = `sha256:${"a".repeat(64)}`;
const headingReference = {
  sourceFileId: "source-1",
  sourceVersion,
  heading: "Retry procedure",
} satisfies SourceReference;
const lineReference = {
  sourceFileId: "source-1",
  sourceVersion,
  lineStart: 2,
  lineEnd: 4,
} satisfies SourceReference;

export const draftQuiz = {
  schemaVersion: "1",
  sourceSet: {
    id: "source-set-1",
    selectedPaths: ["/synthetic/retry-runbook"],
    roots: [{ id: "root-1", path: "/synthetic/retry-runbook" }],
    collectionConfig: {
      additionalExtensions: [],
      maxFileBytes: 1048576,
      maxFiles: 200,
      maxTotalBytes: 20971520,
    },
  },
  sourceFiles: [{
    id: "source-1",
    sourceSetId: "source-set-1",
    rootId: "root-1",
    path: "retry.md",
    kind: "git",
    version: sourceVersion,
    gitCommit: null,
  }],
  topic: {
    id: "topic-1",
    product: "Synthetic retry service",
    title: "Retries",
    audience: "engineering",
    learningGoal: "Identify steps to take before a retry",
  },
  engineeringProcesses: [{
    id: "process-1",
    topicId: "topic-1",
    name: "Retry procedure",
    sourceRefs: [headingReference],
  }],
  contentWorkflow: {
    id: "workflow-1",
    version: "1",
    steps: ["collect", "draft", "review", "validate", "publish-locally"],
  },
  generationRun: {
    id: "run-1",
    contentWorkflowId: "workflow-1",
    topicId: "topic-1",
    sourceSetId: "source-set-1",
    requestedQuestionCount: 2,
    instructionsVersion: "1",
    generatedAt: "2026-12-19T00:00:00Z",
  },
  quiz: {
    id: "quiz-1",
    topicId: "topic-1",
    engineeringProcessId: "process-1",
    title: "Retry procedure",
    questionIds: ["q-1", "q-2"],
    contentVersion: "1",
  },
  questions: [
    {
      id: "q-1",
      quizId: "quiz-1",
      prompt: "Where are the retry steps documented?",
      type: "single_answer",
      choices: [{ id: "a", text: "The retry runbook" }, { id: "b", text: "The style guide" }],
      correctChoiceIds: ["a"],
      explanation: "The runbook contains the retry procedure.",
      sourceRefs: [headingReference],
      review: { status: "draft" },
    },
    {
      id: "q-2",
      quizId: "quiz-1",
      prompt: "What should you do before retrying?",
      type: "multiple_answer",
      choices: [
        { id: "a", text: "Check the previous attempt" },
        { id: "b", text: "Record the failure" },
        { id: "c", text: "Skip the runbook" },
      ],
      correctChoiceIds: ["a", "b"],
      explanation: "The procedure requires checking the attempt and recording the failure.",
      sourceRefs: [lineReference],
      review: { status: "draft" },
    },
  ],
} satisfies DraftQuizDocument;
