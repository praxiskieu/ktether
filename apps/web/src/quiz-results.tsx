import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { keepDialogFocus } from "./dialog-focus.js";
import type { PracticeSession } from "./practice-plan.js";
import { outcomeLabels, type AnswerOutcome } from "./question-card.js";

const passingPercent = 80;
const percentage = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

interface QuizResultsProps {
  session: PracticeSession;
  outcomes: ReadonlyMap<number, AnswerOutcome>;
  flags: ReadonlySet<number>;
  reviewedIndex?: number;
  onReview: (index: number) => void;
  onRetake: () => void;
}

interface ResultReviewProps extends Omit<QuizResultsProps, "onRetake"> {
  opener: RefObject<HTMLButtonElement | null>;
  id: string;
  onClose: () => void;
}

function ResultReview({ session, outcomes, flags, reviewedIndex, onReview, opener, id, onClose }: ResultReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const reviewedQuestion = useRef<HTMLButtonElement>(null);
  const title = `${id}-title`;

  useLayoutEffect(() => {
    const element = dialog.current;
    opener.current?.focus();
    element?.showModal();
    (reviewedQuestion.current ?? closeButton.current)?.focus();
    return () => element?.close();
  }, [opener]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog
      id={id}
      ref={dialog}
      className="submission-dialog result-review-dialog"
      aria-labelledby={title}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="result-review-heading">
        <h2 id={title}>Review questions</h2>
        <button ref={closeButton} className="secondary" onClick={close}>Close</button>
      </div>
      <div className="summary-table-scroll" role="region" aria-labelledby={title} tabIndex={0}>
        <table className="summary-table" aria-labelledby={title}>
          <thead><tr><th scope="col">No.</th><th scope="col">Question</th><th scope="col">Result</th></tr></thead>
          <tbody>{session.items.map(({ question, quiz }, index) => {
            const outcome = outcomes.get(index) ?? "skipped";
            const context = [session.mixed ? quiz.quiz.title : "", flags.has(index) ? "Flagged" : ""].filter(Boolean);
            return (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <button
                    className="text-action summary-question"
                    ref={reviewedIndex === index ? reviewedQuestion : undefined}
                    onClick={() => {
                      dialog.current?.close();
                      onReview(index);
                    }}
                  >{question.prompt}</button>
                  {context.length > 0 && <span className="summary-topic">{context.join(" · ")}</span>}
                </td>
                <td><span className={`summary-outcome answer-${outcome}`}>{outcomeLabels[outcome]}</span></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </dialog>
  );
}

export function QuizResults({ session, outcomes, flags, reviewedIndex, onReview, onRetake }: QuizResultsProps) {
  const [reviewOpen, setReviewOpen] = useState(reviewedIndex !== undefined);
  const [initialRow, setInitialRow] = useState(reviewedIndex);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (reviewedIndex === undefined) heading.current?.focus();
  }, [reviewedIndex]);

  const { title, items, mixed, mode } = session;
  const quiz = items[0]?.quiz;
  const total = items.length;
  const correct = [...outcomes.values()].filter((outcome) => outcome === "correct").length;
  const incorrect = [...outcomes.values()].filter((outcome) => outcome === "incorrect").length;
  const skipped = total - correct - incorrect;
  const passed = correct * 100 >= passingPercent * total;
  const exam = mode === "exam";
  const topics = new Set(items.map(({ quiz: itemQuiz }) => itemQuiz.quiz.id));
  const context = mixed ? `${title} · ${topics.size} topics`
    : quiz ? `${title} · ${quiz.topic.product} · ${quiz.topic.audience} · Version ${quiz.quiz.contentVersion}` : title;

  return (
    <>
      <section className={`quiz-summary${exam ? " exam-result-card" : ""}`}>
        <h1 ref={heading} tabIndex={-1} aria-describedby={`${id}-score`}>{exam ? "Exam results" : "Practice summary"}</h1>
        {exam ? <>
          <div className="exam-result-context">
            <p className="result-context">{context}</p>
            <span className={`exam-verdict ${passed ? "answer-correct" : "answer-incorrect"}`}>
              {passed ? "Passed" : "Did not pass"}
            </span>
          </div>
          <dl className="exam-metrics">
            <div className="exam-metric" id={`${id}-score`}>
              <dt>Score</dt>
              <dd>{percentage.format(correct / total)}<span className="metric-note">{correct}/{total} correct · Pass at {passingPercent}%</span></dd>
            </div>
            <div className="exam-metric answer-correct"><dt>Correct</dt><dd>{correct}</dd></div>
            <div className="exam-metric answer-incorrect"><dt>Incorrect</dt><dd>{incorrect}</dd></div>
            {skipped > 0 && <div className="exam-metric answer-skipped"><dt>Skipped</dt><dd>{skipped}</dd></div>}
          </dl>
        </> : <>
          <p className="result-context">{context}</p>
          <p className="result-score" id={`${id}-score`}><strong>{correct}/{total}</strong> questions correct</p>
        </>}
        <div className={`summary-actions ${exam ? "exam-result-actions" : "practice-summary-actions"}`}>
          <button
            ref={opener}
            className="primary"
            aria-haspopup="dialog"
            onClick={() => {
              setInitialRow(undefined);
              setReviewOpen(true);
            }}
          >{exam ? "See details" : "Show questions"}</button>
          <button className="secondary" onClick={onRetake}>Try again</button>
        </div>
      </section>
      {reviewOpen && <ResultReview
        session={session}
        outcomes={outcomes}
        flags={flags}
        reviewedIndex={initialRow}
        onReview={onReview}
        opener={opener}
        id={`${id}-review`}
        onClose={() => setReviewOpen(false)}
      />}
    </>
  );
}
