'use strict';

// Static learner-facing copy from the synthetic demo fixtures.
globalThis.ktetherReferenceTopics = [
  {
    "title": "Deployment rollback",
    "product": "Synthetic checkout service",
    "audience": "Release engineering",
    "learningGoal": "Recognize the rollback trigger and verify recovery.",
    "contentVersion": "1",
    "questions": [
      {
        "id": "rollback-trigger",
        "prompt": "When does the synthetic runbook call for a rollback?",
        "type": "single_answer",
        "choices": [
          "The checkout error rate stays above 5% for three consecutive minutes.",
          "The checkout error rate briefly reaches 5%.",
          "The rollout completes without errors."
        ],
        "correct": [
          0
        ],
        "explanation": "The runbook requires an error rate above 5% for three consecutive minutes after rollout.",
        "evidence": {
          "file": "sources/markdown/deployment-rollback.md",
          "location": "Heading: Rollback trigger"
        }
      },
      {
        "id": "rollback-recovery",
        "prompt": "What should you verify before closing the rollout incident?",
        "type": "multiple_answer",
        "choices": [
          "The stable version is serving traffic.",
          "Another rollout has already started.",
          "The checkout error rate has returned to baseline."
        ],
        "correct": [
          0,
          2
        ],
        "explanation": "Both the stable version serving traffic and a return to baseline errors are required by the recovery checks.",
        "evidence": {
          "file": "sources/markdown/deployment-rollback.md",
          "location": "Heading: Recovery checks"
        }
      }
    ]
  },
  {
    "title": "Incident handoff",
    "product": "Synthetic alerting service",
    "audience": "On-call engineering",
    "learningGoal": "Transfer incident ownership and record what the incoming responder needs.",
    "contentVersion": "1",
    "questions": [
      {
        "id": "handoff-ownership",
        "prompt": "When does ownership transfer to the incoming responder?",
        "type": "single_answer",
        "choices": [
          "When the outgoing responder's shift ends.",
          "When the incoming responder accepts ownership in the incident record.",
          "When the first handoff note is drafted."
        ],
        "correct": [
          1
        ],
        "explanation": "The outgoing responder stays responsible until the incoming responder explicitly accepts in the incident record.",
        "evidence": {
          "file": "sources/markdown/incident-handoff.md",
          "location": "Heading: Ownership transfer"
        }
      },
      {
        "id": "handoff-notes",
        "prompt": "Which details belong in the handoff notes?",
        "type": "multiple_answer",
        "choices": [
          "The current customer impact.",
          "The next action and its owner.",
          "An unrelated closed incident."
        ],
        "correct": [
          0,
          1
        ],
        "explanation": "The handoff notes record current customer impact and identify the next action and its owner.",
        "evidence": {
          "file": "sources/markdown/incident-handoff.md",
          "location": "Heading: Handoff notes"
        }
      }
    ]
  },
  {
    "product": "Synthetic retry service",
    "title": "Retry procedure",
    "audience": "engineering",
    "learningGoal": "Identify the checks and wait time before retrying.",
    "contentVersion": "1",
    "questions": [
      {
        "id": "q-1",
        "prompt": "How long does the retry policy wait before retrying?",
        "type": "single_answer",
        "choices": [
          "30 seconds",
          "5 seconds"
        ],
        "correct": [
          0
        ],
        "explanation": "The policy sets retryDelaySeconds to 30.",
        "evidence": {
          "file": "sources/git/retry-policy.json",
          "location": "Line 3"
        }
      },
      {
        "id": "q-2",
        "prompt": "Which actions does the runbook call for before retrying?",
        "type": "multiple_answer",
        "choices": [
          "Check the previous attempt",
          "Record the failure",
          "Discard the incident notes"
        ],
        "correct": [
          0,
          1
        ],
        "explanation": "The Before retrying section requires both checks.",
        "evidence": {
          "file": "sources/markdown/retry-runbook.md",
          "location": "Heading: Before retrying"
        }
      }
    ]
  }
];
