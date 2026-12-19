import type { QuestionType } from "./draft.js";

/** Scores a selection against the recorded answer for one question. */
export function isCorrectAnswer(
  question: { readonly type: QuestionType; readonly correctChoiceIds: readonly string[] },
  selectedChoiceIds: readonly string[],
): boolean {
  const { type, correctChoiceIds } = question;
  if (correctChoiceIds.length !== selectedChoiceIds.length) return false;

  if (type === "single_answer") {
    return correctChoiceIds.length === 1 && selectedChoiceIds[0] === correctChoiceIds[0];
  }

  if (correctChoiceIds.length < 2) return false;
  const remaining = new Set(correctChoiceIds);
  for (const id of selectedChoiceIds) {
    if (!remaining.delete(id)) return false;
  }
  return remaining.size === 0;
}
