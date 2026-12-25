import type { QuizSummary } from "@quiz/core";
import { useEffect, useId, useRef, useState } from "react";
import { examSecondsPerQuestion, formatExamDuration } from "./exam-timing.js";
import { allocateQuestions, defaultQuestionCount, questionCount, type PracticePlan, type QuizMode } from "./practice-plan.js";

interface PracticeDialogProps {
  quizzes: QuizSummary[];
  mode: QuizMode;
  onCancel: () => void;
  onStart: (plan: PracticePlan) => void;
}

export function PracticeDialog({ quizzes, mode, onCancel, onStart }: PracticeDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const totalInput = useRef<HTMLInputElement>(null);
  const id = useId();
  const available = quizzes.reduce((sum, quiz) => sum + quiz.questionCount, 0);
  const exam = mode === "exam";
  const title = exam ? "Custom exam" : "Custom practice";
  const [length, setLength] = useState(() => exam ? String(Math.min(defaultQuestionCount, available)) : "");
  const [shares, setShares] = useState<ReadonlyMap<string, string>>(() => new Map());
  const total = Number(length);
  const selected = quizzes.filter((quiz) => shares.has(quiz.id));
  const percentages = selected.map((quiz) => Number(shares.get(quiz.id) ?? 0));
  const assigned = percentages.reduce((sum, share) => sum + share, 0);
  const wholeShares = percentages.every((share) => Number.isInteger(share) && share >= 1 && share <= 100);
  const wholeTotal = total >= 1 && Number.isSafeInteger(total) && Number.isSafeInteger(total * 100);
  const counts = wholeTotal && total <= available && wholeShares && assigned === 100
    ? allocateQuestions(total, percentages) : [];
  const planned = new Map(selected.map((quiz, index) => [quiz.id, counts[index]]));
  const shortfall = selected.find((quiz, index) => counts[index] > quiz.questionCount);

  let feedback = "";
  if (!wholeTotal) feedback = "Enter a whole number of questions.";
  else if (total > available) feedback = `Choose up to ${questionCount(available)}.`;
  else if (!selected.length) feedback = "Select at least one topic.";
  else if (!wholeShares) feedback = "Enter a whole percentage from 1 to 100 for each selected topic.";
  else if (assigned !== 100) feedback = "Topic percentages must add up to 100%.";
  else if (shortfall) feedback = `${shortfall.title} has only ${questionCount(shortfall.questionCount)} available.`;
  else if (counts.includes(0)) feedback = "Adjust the total or shares so each selected topic gets at least one question.";

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    totalInput.current?.focus();
    return () => element?.close();
  }, []);

  function toggleTopic(quizId: string) {
    const topics = quizzes.filter((quiz) => quiz.id === quizId ? !shares.has(quizId) : shares.has(quiz.id));
    if (!topics.length) {
      setShares(new Map());
      return;
    }
    const even = Math.floor(100 / topics.length);
    const remainder = 100 % topics.length;
    setShares(new Map(topics.map((quiz, index) => [quiz.id, String(even + Number(index < remainder))])));
  }

  function updateShare(quizId: string, value: string) {
    const updated = new Map(shares).set(quizId, value);
    const share = Number(value);
    if (selected.length === 2 && Number.isInteger(share) && share > 0 && share < 100) {
      const other = selected.find((quiz) => quiz.id !== quizId);
      if (other) updated.set(other.id, String(100 - share));
    }
    setShares(updated);
  }

  return (
    <dialog
      ref={dialog}
      className="submission-dialog practice-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-intro`}
      onCancel={(event) => {
        event.preventDefault();
        dialog.current?.close();
        onCancel();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
        const inputs = event.currentTarget.querySelectorAll<HTMLElement>("input:enabled, button:enabled");
        const first = inputs[0];
        const last = inputs[inputs.length - 1];
        if (event.shiftKey ? event.target === first : event.target === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
    >
      <form noValidate onSubmit={(event) => {
        event.preventDefault();
        if (feedback) return;
        dialog.current?.close();
        onStart({
          title: selected.length === 1 ? selected[0].title + (exam ? " exam" : "") : title,
          mode,
          allocations: selected.map((quiz, index) => ({ quiz, count: counts[index] })),
        });
      }}>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className="practice-intro" id={`${id}-intro`}>
          {exam ? "Set a total, choose topics, and assign their shares. The timer starts when you begin."
            : "Set a total, then choose topics and their percentages."}
        </p>
        <div className="practice-length">
          <label htmlFor={`${id}-total`}>Total questions</label>
          <input
            ref={totalInput}
            className="practice-number"
            id={`${id}-total`}
            type="number"
            min={1}
            max={available}
            step={1}
            required
            aria-describedby={`${id}-available`}
            value={length}
            onChange={(event) => setLength(event.currentTarget.value)}
          />
          <p className="practice-available" id={`${id}-available`}>{questionCount(available)} available</p>
        </div>
        {exam && <p className="exam-time-limit" role="status">
          Time limit {wholeTotal && total <= available ? formatExamDuration(total * examSecondsPerQuestion) : "—"}
        </p>}
        <table className="practice-topics">
          <thead><tr><th scope="col">Topic</th><th scope="col">Planned</th><th scope="col">Share</th></tr></thead>
          <tbody>
            {quizzes.map((quiz) => (
              <tr key={quiz.id}>
                <th scope="row">
                  <label className="practice-topic-label">
                    <input
                      type="checkbox"
                      aria-label={quiz.title}
                      checked={shares.has(quiz.id)}
                      onChange={() => toggleTopic(quiz.id)}
                    />
                    <span>{quiz.title}<small className="practice-topic-availability">{quiz.questionCount} available</small></span>
                  </label>
                </th>
                <td className="practice-plan">{planned.get(quiz.id) ?? "—"}</td>
                <td className="practice-topic-share">
                  {shares.has(quiz.id) ? (
                    <span className="practice-percentage">
                      <input
                        className="practice-number"
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        aria-label={`Percentage for ${quiz.title}`}
                        value={shares.get(quiz.id)}
                        onChange={(event) => updateShare(quiz.id, event.currentTarget.value)}
                      />%
                    </span>
                  ) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="practice-summary" role="status">
          <p className="practice-total">Assigned: {assigned}% of 100%</p>
          {feedback && <p className="practice-feedback">{feedback}</p>}
        </div>
        <div className="submission-actions">
          <button type="button" className="secondary" onClick={() => {
            dialog.current?.close();
            onCancel();
          }}>Cancel</button>
          <button type="submit" className="primary" disabled={Boolean(feedback)}>{exam ? "Begin exam" : "Start practice"}</button>
        </div>
      </form>
    </dialog>
  );
}
