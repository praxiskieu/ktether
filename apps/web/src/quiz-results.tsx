import { Fragment, useId, useLayoutEffect, useRef, useState, type CSSProperties, type Ref, type RefObject } from "react";
import { keepDialogFocus } from "./dialog-focus.js";
import type { PracticeQuestion, PracticeSession } from "./practice-plan.js";
import { OutcomeMark, outcomeLabels, type AnswerOutcome } from "./question-card.js";

const passingPercent = 80;
const percentage = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

interface QuizResultsProps {
  session: PracticeSession;
  outcomes: ReadonlyMap<number, AnswerOutcome>;
  selections: ReadonlyMap<number, readonly string[]>;
  flags: ReadonlySet<number>;
  reviewedIndex?: number;
  practiceDetailed: boolean;
  onPracticeDetails: (detailed: boolean) => void;
  onReview: (index: number) => void;
  onRetake: () => void;
}

interface ReviewTableProps extends Pick<QuizResultsProps, "session" | "outcomes" | "selections" | "flags" | "reviewedIndex" | "onReview"> {
  detailed?: boolean;
  rowRef?: Ref<HTMLButtonElement>;
  title: string;
}

function ReviewDetail({ question, selected }: { question: PracticeQuestion["question"]; selected: readonly string[] }) {
  const groups = [
    { label: "Your choices", ids: selected },
    { label: "Correct choices", ids: question.correctChoiceIds },
  ];
  return (
    <div className="practice-review-detail">
      <dl className="practice-review-choices">
        {groups.map(({ label, ids }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{ids.length ? <ul>{question.choices.filter(({ id }) => ids.includes(id))
              .map(({ id, text }) => <li key={id}>{text}</li>)}</ul> : "None"}</dd>
          </div>
        ))}
      </dl>
      <p><strong>Explanation:</strong> {question.explanation}</p>
    </div>
  );
}

function ReviewTable({ session, outcomes, selections, flags, reviewedIndex, onReview, detailed, rowRef, title }: ReviewTableProps) {
  const id = useId();
  const practice = session.mode === "practice";
  return (
    <table className="summary-table" aria-labelledby={title}>
      <thead><tr><th scope="col">No.</th><th scope="col">Question</th><th scope="col">Result</th></tr></thead>
      <tbody>{session.items.map(({ question, quiz }, index) => {
        const outcome = outcomes.get(index) ?? "skipped";
        const context = [session.mixed ? quiz.quiz.title : "", `ID ${question.id}`, flags.has(index) ? "Flagged" : ""]
          .filter(Boolean).join(" · ");
        const promptId = `${id}-prompt-${index}`;
        const contextId = `${id}-context-${index}`;
        return (
          <Fragment key={index}>
            <tr>
              <td>{index + 1}</td>
              <td>
                <button
                  type="button"
                  className="text-action summary-question"
                  ref={reviewedIndex === index ? rowRef : undefined}
                  aria-labelledby={practice ? promptId : undefined}
                  aria-describedby={contextId}
                  onClick={() => onReview(index)}
                >
                  {practice ? <>
                    <span id={promptId} className="summary-question-prompt">{question.prompt}</span>
                    <span id={contextId} className="summary-topic">{context}</span>
                  </> : question.prompt}
                </button>
                {!practice && <span id={contextId} className="summary-topic">{context}</span>}
              </td>
              <td><span className={`summary-outcome answer-${outcome}`}>{outcomeLabels[outcome]}</span></td>
            </tr>
            {detailed && <tr>
              <td colSpan={3} className="practice-review-detail-cell">
                <ReviewDetail question={question} selected={selections.get(index) ?? []} />
              </td>
            </tr>}
          </Fragment>
        );
      })}</tbody>
    </table>
  );
}

interface ExamReviewProps extends Omit<ReviewTableProps, "title" | "rowRef" | "detailed"> {
  opener: RefObject<HTMLButtonElement | null>;
  id: string;
  onClose: () => void;
}

function ExamReview({ opener, id, onReview, onClose, ...table }: ExamReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const reviewedQuestion = useRef<HTMLButtonElement>(null);
  const title = `${id}-title`;

  useLayoutEffect(() => {
    const element = dialog.current;
    opener.current?.focus({ preventScroll: true });
    element?.showModal();
    (reviewedQuestion.current ?? closeButton.current)?.focus();
    return () => element?.close();
  }, [opener]);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog id={id} ref={dialog} className="submission-dialog result-review-dialog" aria-labelledby={title}
      onKeyDown={keepDialogFocus} onCancel={(event) => {
        event.preventDefault();
        close();
      }}>
      <div className="result-review-heading">
        <h2 id={title}>Review questions</h2>
        <button ref={closeButton} type="button" className="secondary" onClick={close}>Close</button>
      </div>
      <div className="summary-table-scroll" role="region" aria-labelledby={title} tabIndex={0}>
        <ReviewTable {...table} title={title} rowRef={reviewedQuestion} onReview={(index) => {
          dialog.current?.close();
          onReview(index);
        }} />
      </div>
    </dialog>
  );
}

interface Score {
  correct: number;
  incorrect: number;
  total: number;
}

interface ResultContext {
  context: string;
  score: Score;
}

function PracticeSummary({ context, score, ...props }: QuizResultsProps & ResultContext) {
  const { correct, total } = score;
  const { practiceDetailed, onPracticeDetails, reviewedIndex, onRetake } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewedQuestion = useRef<HTMLButtonElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    (reviewedIndex === undefined ? heading.current : reviewedQuestion.current)?.focus();
  }, [reviewedIndex]);

  return (
    <>
      <div className="practice-summary-header">
        <h1 ref={heading} tabIndex={-1} aria-describedby={`${id}-score`}>Practice summary</h1>
        <p className="result-context">{context}</p>
        <p className="result-score" id={`${id}-score`}><strong>{correct}/{total}</strong> questions correct</p>
        <div className="summary-actions practice-summary-actions">
          <button type="button" className="primary" aria-controls={`${id}-review`} aria-expanded={practiceDetailed}
            onClick={() => onPracticeDetails(!practiceDetailed)}>{practiceDetailed ? "Show minimal" : "Show details"}</button>
          <button type="button" className="secondary" onClick={onRetake}>Try again</button>
        </div>
      </div>
      <div id={`${id}-review`} className="summary-table-scroll practice-summary-review" role="region"
        aria-label="Review questions" tabIndex={0}>
        <span id={`${id}-table`} hidden>Review questions</span>
        <ReviewTable {...props} title={`${id}-table`} rowRef={reviewedQuestion} detailed={practiceDetailed} />
      </div>
    </>
  );
}

function ExamResults({ context, score, ...props }: QuizResultsProps & ResultContext) {
  const { correct, incorrect, total } = score;
  const { reviewedIndex, onRetake } = props;
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [reviewOpen, setReviewOpen] = useState(reviewedIndex !== undefined);
  const [initialRow, setInitialRow] = useState(reviewedIndex);
  const skipped = total - correct - incorrect;
  const passed = correct * 100 >= passingPercent * total;
  const outcome = passed ? "correct" : "incorrect";
  const scoreText = percentage.format(correct / total);
  const ringStyle: CSSProperties & { "--score": string } = { "--score": `${correct / total * 100}%` };

  useLayoutEffect(() => {
    if (reviewedIndex === undefined) heading.current?.focus();
  }, [reviewedIndex]);

  return (
    <>
      <section className="exam-result-card">
        <h1 ref={heading} tabIndex={-1} aria-describedby={`${id}-score`}>Exam results</h1>
        <p className="result-context">{context}</p>
        <p id={`${id}-score`} hidden>{scoreText}, {correct} of {total} correct. Pass mark {passingPercent}%.</p>
        <div className="exam-score-layout">
          <div className="exam-score-ring" style={ringStyle}><strong>{scoreText}</strong></div>
          <div className="exam-result-stats">
            <p className={`exam-verdict answer-${outcome}`}>
              <OutcomeMark outcome={outcome} />{passed ? "Passed" : "Did not pass"}
            </p>
            <p className="pass-mark">Pass mark: {passingPercent}%</p>
            <dl className="exam-metrics">
              <div className="exam-metric"><dt>Correct</dt><dd>{correct}</dd></div>
              <div className="exam-metric"><dt>Incorrect</dt><dd>{incorrect}</dd></div>
              {skipped > 0 && <div className="exam-metric"><dt>Skipped</dt><dd>{skipped}</dd></div>}
            </dl>
          </div>
        </div>
        <div className="summary-actions exam-result-actions">
          <button ref={opener} type="button" className="primary" aria-haspopup="dialog" onClick={() => {
            setInitialRow(undefined);
            setReviewOpen(true);
          }}>See details</button>
          <button type="button" className="secondary" onClick={onRetake}>Try again</button>
        </div>
      </section>
      {reviewOpen && <ExamReview {...props} reviewedIndex={initialRow} opener={opener} id={`${id}-review`}
        onClose={() => setReviewOpen(false)} />}
    </>
  );
}

export function QuizResults(props: QuizResultsProps) {
  const { session, outcomes } = props;
  const { title, items, mixed, mode } = session;
  const quiz = items[0]?.quiz;
  const score: Score = { correct: 0, incorrect: 0, total: items.length };
  for (const outcome of outcomes.values()) {
    if (outcome !== "skipped") score[outcome]++;
  }
  const topics = new Set(items.map(({ quiz: itemQuiz }) => itemQuiz.quiz.id));
  const context = mixed ? `${title} · ${topics.size} topics`
    : quiz ? `${title} · ${quiz.topic.product} · ${quiz.topic.audience} · Version ${quiz.quiz.contentVersion}` : title;

  return mode === "exam" ? <ExamResults {...props} context={context} score={score} />
    : <PracticeSummary {...props} context={context} score={score} />;
}
