export const additionalTopics = [
  {
    topic: {
      id: "deployment-rollback",
      title: "Deployment rollback",
      product: "Synthetic checkout service",
      audience: "Release engineering",
      learningGoal: "Recognize the rollback trigger and verify recovery.",
    },
    questions: [
      {
        id: "rollback-trigger",
        type: "single_answer",
        prompt: "When does the synthetic runbook call for a rollback?",
        choices: [
          { id: "a", text: "The checkout error rate stays above 5% for three consecutive minutes." },
          { id: "b", text: "The checkout error rate briefly reaches 5%." },
          { id: "c", text: "The rollout completes without errors." },
        ],
        correctChoiceIds: ["a"],
        explanation: "The runbook requires an error rate above 5% for three consecutive minutes after rollout.",
        heading: "Rollback trigger",
      },
      {
        id: "rollback-recovery",
        type: "multiple_answer",
        prompt: "What should you verify before closing the rollout incident?",
        choices: [
          { id: "a", text: "The stable version is serving traffic." },
          { id: "b", text: "Another rollout has already started." },
          { id: "c", text: "The checkout error rate has returned to baseline." },
        ],
        correctChoiceIds: ["a", "c"],
        explanation: "Both the stable version serving traffic and a return to baseline errors are required by the recovery checks.",
        heading: "Recovery checks",
      },
    ],
  },
  {
    topic: {
      id: "incident-handoff",
      title: "Incident handoff",
      product: "Synthetic alerting service",
      audience: "On-call engineering",
      learningGoal: "Transfer incident ownership and record what the incoming responder needs.",
    },
    questions: [
      {
        id: "handoff-ownership",
        type: "single_answer",
        prompt: "When does ownership transfer to the incoming responder?",
        choices: [
          { id: "a", text: "When the outgoing responder's shift ends." },
          { id: "b", text: "When the incoming responder accepts ownership in the incident record." },
          { id: "c", text: "When the first handoff note is drafted." },
        ],
        correctChoiceIds: ["b"],
        explanation: "The outgoing responder stays responsible until the incoming responder explicitly accepts in the incident record.",
        heading: "Ownership transfer",
      },
      {
        id: "handoff-notes",
        type: "multiple_answer",
        prompt: "Which details belong in the handoff notes?",
        choices: [
          { id: "a", text: "The current customer impact." },
          { id: "b", text: "The next action and its owner." },
          { id: "c", text: "An unrelated closed incident." },
        ],
        correctChoiceIds: ["a", "b"],
        explanation: "The handoff notes record current customer impact and identify the next action and its owner.",
        heading: "Handoff notes",
      },
    ],
  },
];
