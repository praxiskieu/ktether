import type { ApprovedReview, ReviewedQuizDocument } from "../../packages/core/src/index.js";
import { draftQuiz } from "./draft-quiz.js";

const firstQuestion = draftQuiz.questions[0]!;
const secondQuestion = draftQuiz.questions[1]!;

// Synthetic records exercise schema validation only. The digest is a placeholder.
export const syntheticApproval = {
  status: "approved",
  reviewerName: "Synthetic fixture reviewer",
  reviewedAt: "2026-12-19T01:02:03Z",
  contentDigest: `sha256:${"b".repeat(64)}`,
} satisfies ApprovedReview;

export const reviewedQuiz = {
  ...draftQuiz,
  quiz: { ...draftQuiz.quiz, questionIds: ["q-1", "q-2", "q-3"] },
  questions: [
    {
      ...firstQuestion,
      review: syntheticApproval,
    },
    {
      ...secondQuestion,
      correctChoiceIds: [],
      explanation: null,
      evidenceGap: "The draft procedure conflicts with the source.",
      review: { status: "rejected" },
    },
    {
      ...firstQuestion,
      id: "q-3",
      review: { status: "draft" },
    },
  ],
} satisfies ReviewedQuizDocument;
