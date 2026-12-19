export const retryTopic = {
  id: "retry-procedure",
  product: "Synthetic retry service",
  title: "Retry procedure",
  audience: "engineering",
  learningGoal: "Identify the checks and wait time before retrying.",
};

function reference(source, location) {
  return { sourceFileId: source.id, sourceVersion: source.version, ...location };
}

function withQuestions(document, questions) {
  return {
    ...document,
    quiz: { ...document.quiz, questionIds: questions.map(({ id }) => id) },
    questions,
  };
}

export function buildContent({ sourceSet, sourceFiles }) {
  const [policy, runbook] = sourceFiles;
  const delay = reference(policy, { lineStart: 3, lineEnd: 3 });
  const beforeRetry = reference(runbook, { heading: "Before retrying" });
  const conflictingLimits = [
    reference(policy, { lineStart: 2, lineEnd: 2 }),
    reference(runbook, { heading: "Retry limit" }),
  ];
  const contentWorkflow = {
    id: "local-authoring",
    version: "1",
    steps: ["collect", "draft", "review", "validate", "publish-locally"],
  };
  const base = {
    schemaVersion: "1",
    sourceSet,
    sourceFiles,
    topic: retryTopic,
    engineeringProcesses: [{
      id: "retry-process",
      topicId: retryTopic.id,
      name: "Prepare a retry",
      sourceRefs: [delay, beforeRetry],
    }],
    contentWorkflow,
    generationRun: {
      id: "synthetic-retry-run",
      contentWorkflowId: contentWorkflow.id,
      topicId: retryTopic.id,
      sourceSetId: sourceSet.id,
      requestedQuestionCount: 4,
      instructionsVersion: "1",
      generatedAt: "2026-01-01T00:00:00Z",
    },
    quiz: {
      id: "retry-quiz",
      topicId: retryTopic.id,
      engineeringProcessId: "retry-process",
      title: retryTopic.title,
      contentVersion: "1",
    },
  };

  const questions = [
    {
      id: "q-1",
      prompt: "How long does the retry policy wait before retrying?",
      type: "single_answer",
      choices: [{ id: "a", text: "30 seconds" }, { id: "b", text: "5 seconds" }],
      correctChoiceIds: ["a"],
      explanation: "The policy sets retryDelaySeconds to 30.",
      sourceRefs: [delay],
    },
    {
      id: "q-2",
      prompt: "Which actions does the runbook call for before retrying?",
      type: "multiple_answer",
      choices: [
        { id: "a", text: "Check the previous attempt" },
        { id: "b", text: "Record the failure" },
        { id: "c", text: "Discard the incident notes" },
      ],
      correctChoiceIds: ["a", "b"],
      explanation: "The Before retrying section requires both checks.",
      sourceRefs: [beforeRetry],
    },
    {
      id: "q-3",
      prompt: "How many retries are allowed?",
      type: "single_answer",
      choices: [{ id: "a", text: "Two" }, { id: "b", text: "Three" }],
      correctChoiceIds: [],
      explanation: null,
      sourceRefs: conflictingLimits,
      evidenceGap: "The runbook says two retries and the Git policy says three.",
    },
    {
      id: "q-4",
      prompt: "Which retry counter should the service reset?",
      type: "single_answer",
      choices: [{ id: "a", text: "The local counter" }, { id: "b", text: "The shared counter" }],
      correctChoiceIds: [],
      explanation: null,
      sourceRefs: [],
      evidenceGap: "Neither selected source describes resetting a counter.",
    },
  ];

  const draft = withQuestions(base, questions.map((question) => ({
    ...question,
    quizId: base.quiz.id,
    review: { status: "draft" },
  })));
  const [single, multiple, unresolved, unsupported] = draft.questions;
  const approved = [single, multiple].map((question) => ({
    ...question,
    review: {
      status: "approved",
      reviewerName: "Synthetic schema fixture",
      reviewedAt: "2026-01-01T00:01:00Z",
      // Structural placeholder until the reviewed-content digest task.
      contentDigest: `sha256:${"0".repeat(64)}`,
    },
  }));
  const reviewed = withQuestions(base, [
    ...approved,
    unresolved,
    { ...unsupported, review: { status: "rejected" } },
  ]);
  const published = withQuestions(base, approved);

  const handoffTopic = {
    ...retryTopic,
    id: "retry-handoff",
    title: "Retry handoff",
    learningGoal: "Identify what to include in a retry handoff.",
  };
  const handoffQuiz = {
    id: "handoff-quiz",
    title: handoffTopic.title,
    topicId: handoffTopic.id,
    contentVersion: "1",
  };
  const handoffDraft = withQuestions({
    ...base,
    topic: handoffTopic,
    quiz: handoffQuiz,
    engineeringProcesses: [],
    generationRun: {
      ...base.generationRun,
      id: "synthetic-handoff-run",
      topicId: handoffTopic.id,
      requestedQuestionCount: 1,
    },
  }, [{
    id: "handoff-q-1",
    quizId: handoffQuiz.id,
    prompt: "Which identifier should be included in the retry handoff?",
    type: "single_answer",
    choices: [{ id: "a", text: "The previous attempt ID" }, { id: "b", text: "The style guide ID" }],
    correctChoiceIds: ["a"],
    explanation: "The runbook lists the previous attempt ID under Retry handoff.",
    sourceRefs: [reference(runbook, { heading: "Retry handoff" })],
    review: { status: "draft" },
  }]);

  return { draft, reviewed, published, handoffDraft };
}
