import type { PublishedQuizPackage } from "../../packages/core/src/index.js";
import { draftQuiz } from "./draft-quiz.js";
import { syntheticApproval } from "./reviewed-quiz.js";

// The synthetic review digests are placeholders for structural validation tests.
export const publishedQuiz = {
  ...draftQuiz,
  sourceFiles: [draftQuiz.sourceFiles[0]!],
  quiz: { ...draftQuiz.quiz, questionIds: ["q-1", "q-2"] },
  questions: [
    { ...draftQuiz.questions[0]!, review: syntheticApproval },
    {
      ...draftQuiz.questions[1]!,
      review: {
        ...syntheticApproval,
        contentDigest: `sha256:${"c".repeat(64)}`,
      },
    },
  ],
} satisfies PublishedQuizPackage;
