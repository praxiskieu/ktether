import { useId, useLayoutEffect, useRef, useState } from "react";
import { keepDialogFocus } from "./dialog-focus.js";
import { formatExamClock } from "./exam-timing.js";
import { questionCount } from "./practice-plan.js";

export function ExamHeader({ title, seconds }: { title: string; seconds?: number }) {
  return (
    <div className={seconds === undefined ? "exam-header" : "exam-header exam-header-live"}>
      <h1>{title}</h1>
      {seconds !== undefined && <>
        <div className="exam-timer" data-low={seconds <= 60}>
          <span>Time left</span>
          <strong role="timer" aria-label="Exam time remaining">{formatExamClock(seconds)}</strong>
        </div>
        <span className="exam-announcement" aria-live="polite">
          {seconds > 0 && seconds <= 60 ? "One minute or less remains." : ""}
        </span>
      </>}
    </div>
  );
}

interface ExamNavigatorProps {
  position: number;
  total: number;
  selections: ReadonlyMap<number, readonly string[]>;
  flags: ReadonlySet<number>;
  onJump: (index: number) => void;
  onReview: (trigger: HTMLButtonElement) => void;
}

export function ExamNavigator({ position, total, selections, flags, onJump, onReview }: ExamNavigatorProps) {
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 761px)").matches);
  const answered = selections.size;
  return (
    <details className="exam-navigator" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Exam progress <span className="navigator-count" role="status">
        {answered} of {total} answered ({Math.round(answered * 100 / total)}%)
      </span></summary>
      <progress className="navigator-progress" aria-label="Answered questions" max={total} value={answered} />
      <ol className="navigator-grid" aria-label="Jump to question">
        {Array.from({ length: total }, (_, index) => {
          const hasAnswer = selections.has(index);
          const flagged = flags.has(index);
          return <li key={index}>
            <button
              className="navigator-number"
              aria-current={index === position ? "step" : undefined}
              aria-label={`Question ${index + 1}, ${hasAnswer ? "answered" : "unanswered"}${flagged ? ", flagged" : ""}`}
              data-answered={hasAnswer}
              data-flagged={flagged}
              onClick={() => onJump(index)}
            >{String(index + 1).padStart(2, "0")}</button>
          </li>;
        })}
      </ol>
      <button className="primary navigator-finish" onClick={(event) => onReview(event.currentTarget)}>Review and submit</button>
    </details>
  );
}

interface ExamSubmissionProps {
  expired: boolean;
  total: number;
  selections: ReadonlyMap<number, readonly string[]>;
  flags: ReadonlySet<number>;
  onCancel: () => void;
  onJump: (index: number) => void;
  onSubmit: () => void;
}

export function ExamSubmission({ expired, total, selections, flags, onCancel, onJump, onSubmit }: ExamSubmissionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  const unanswered = total - selections.size;
  const issues = Array.from({ length: total }, (_, index) => index).filter((index) => !selections.has(index) || flags.has(index));

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useLayoutEffect(() => {
    (expired ? heading : cancel).current?.focus();
  }, [expired]);

  return (
    <dialog
      ref={dialog}
      className="submission-dialog exam-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`}
      onKeyDown={keepDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        dialog.current?.close();
        onCancel();
      }}
    >
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>{expired ? "Time is up" : "Review your exam"}</h2>
      <p id={`${id}-message`}>
        {unanswered ? `${questionCount(unanswered)} unanswered.` : "All questions answered."}
        {flags.size > 0 && ` ${questionCount(flags.size)} flagged.`}{" "}
        {expired ? "Answers are locked. Submit to see your results."
          : issues.length ? "Select a question to revisit it before submitting." : "Submit when you’re ready."}
      </p>
      {issues.length > 0 && (
        <ul className="exam-review-links" aria-label="Unanswered and flagged questions">
          {issues.map((index) => <li key={index}>
            <button className="secondary" onClick={() => {
              dialog.current?.close();
              onJump(index);
            }}>
              Question {index + 1}{!selections.has(index) && " · Unanswered"}{flags.has(index) && " · Flagged"}
            </button>
          </li>)}
        </ul>
      )}
      <div className="submission-actions">
        <button ref={cancel} className="secondary" onClick={() => {
          dialog.current?.close();
          onCancel();
        }}>{expired ? "Review locked answers" : "Keep answering"}</button>
        <button className="primary" onClick={() => {
          dialog.current?.close();
          onSubmit();
        }}>Submit exam</button>
      </div>
    </dialog>
  );
}
