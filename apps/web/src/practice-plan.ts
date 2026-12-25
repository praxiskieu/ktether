import type { ApprovedQuestion, PublishedQuizPackage, QuizSummary } from "@quiz/core";

export interface PracticeAllocation {
  quiz: QuizSummary;
  count: number;
}

export type QuizMode = "practice" | "exam";

export const defaultQuestionCount = 50;

export interface PracticePlan {
  title: string;
  mode: QuizMode;
  allocations: PracticeAllocation[];
}

export interface PracticeQuestion {
  quiz: PublishedQuizPackage;
  question: ApprovedQuestion;
}

export interface PracticeSession {
  title: string;
  mode: QuizMode;
  mixed: boolean;
  items: PracticeQuestion[];
}

export function quickPracticePlan(quizzes: QuizSummary[], title: string, mode: QuizMode = "practice"): PracticePlan {
  const allocations = quizzes.map((quiz) => ({ quiz, count: 0 }));
  const available = quizzes.reduce((sum, quiz) => sum + quiz.questionCount, 0);
  let remaining = Math.min(defaultQuestionCount, available);

  // Give each topic one question per pass until it runs out or the session is full.
  while (remaining > 0) {
    for (const allocation of allocations) {
      if (allocation.count === allocation.quiz.questionCount) continue;
      allocation.count++;
      if (--remaining === 0) break;
    }
  }
  return { title, mode, allocations: allocations.filter(({ count }) => count > 0) };
}

export function questionCount(count: number) {
  return `${count} ${count === 1 ? "question" : "questions"}`;
}

export function allocateQuestions(total: number, shares: number[]) {
  const quotas = shares.map((share, index) => ({
    index,
    whole: Math.floor(total * share / 100),
    remainder: total * share % 100,
  }));
  const counts = quotas.map(({ whole }) => whole);
  const remaining = total - counts.reduce((sum, count) => sum + count, 0);
  quotas.sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (const { index } of quotas.slice(0, remaining)) counts[index]++;
  return counts;
}
