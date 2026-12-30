import { isCorrectAnswer } from "@quiz/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExamHeader, ExamNavigator, ExamSubmission } from "./exam-controls.js";
import { examSecondsPerQuestion } from "./exam-timing.js";
import type { PracticeSession } from "./practice-plan.js";
import { QuestionCard, type AnswerOutcome } from "./question-card.js";
import { QuizResults } from "./quiz-results.js";

interface QuizAttemptProps {
  session: PracticeSession;
  leaving: boolean;
  onProtect: (protect: boolean) => void;
  onRetake: () => void;
}

export function QuizAttempt({ session, leaving, onProtect, onRetake }: QuizAttemptProps) {
  const { mode, items, title, mixed } = session;
  const total = items.length;
  const exam = mode === "exam";
  const [position, setPosition] = useState(0);
  const [selections, setSelections] = useState<ReadonlyMap<number, readonly string[]>>(() => new Map());
  const [outcomes, setOutcomes] = useState<ReadonlyMap<number, AnswerOutcome>>(() => new Map());
  const [flags, setFlags] = useState<ReadonlySet<number>>(() => new Set());
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewPosition, setReviewPosition] = useState<number>();
  const [returnedFrom, setReturnedFrom] = useState<number>();
  const [practiceDetailed, setPracticeDetailed] = useState(false);
  const [deadline] = useState(() => Date.now() + total * examSecondsPerQuestion * 1000);
  const [seconds, setSeconds] = useState(total * examSecondsPerQuestion);
  const questionPanel = useRef<HTMLElement>(null);
  const feedbackHeading = useRef<HTMLHeadingElement>(null);
  const focusFeedback = useRef(false);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const expiredTrigger = useRef<HTMLButtonElement>(null);
  const expired = exam && seconds === 0;
  const index = reviewPosition ?? position;
  const item = items[index];
  const outcome = outcomes.get(index);
  const selected = selections.get(index) ?? [];

  const updateClock = useCallback(() => {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    setSeconds(remaining);
    if (remaining === 0) setSubmitting(true);
    return remaining === 0;
  }, [deadline]);

  useEffect(() => {
    if (!exam || complete || expired) return;
    const interval = window.setInterval(updateClock, 250);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, [complete, exam, expired, updateClock]);

  useLayoutEffect(() => {
    onProtect(!complete && (exam || selections.size > 0));
  }, [complete, exam, onProtect, selections.size]);

  useLayoutEffect(() => {
    if (!complete || reviewPosition !== undefined) questionPanel.current?.focus();
  }, [complete, position, reviewPosition]);

  useLayoutEffect(() => {
    if (focusFeedback.current && outcome) {
      focusFeedback.current = false;
      feedbackHeading.current?.focus();
    }
  }, [outcome]);

  function jump(next: number) {
    if (next === index) questionPanel.current?.focus();
    if (complete) setReviewPosition(next);
    else setPosition(next);
  }

  function choose(id: string, checked: boolean) {
    if (complete || outcome || (exam && (expired || updateClock()))) return;
    setSelections((previous) => {
      const updated = new Map(previous);
      if (item.question.type === "single_answer") return updated.set(index, [id]);
      const choices = new Set(previous.get(index));
      if (checked) choices.add(id);
      else choices.delete(id);
      if (choices.size) updated.set(index, [...choices]);
      else updated.delete(index);
      return updated;
    });
  }

  function toggleFlag() {
    if (expired || updateClock()) return;
    setFlags((previous) => {
      const updated = new Set(previous);
      if (updated.has(index)) updated.delete(index);
      else updated.add(index);
      return updated;
    });
  }

  function requestExamReview(trigger: HTMLButtonElement) {
    reviewTrigger.current = trigger;
    if (!expired) updateClock();
    setSubmitting(true);
  }

  function submitAnswer() {
    if (!selected.length || outcome) return;
    const correct = isCorrectAnswer(item.question, selected);
    focusFeedback.current = true;
    setOutcomes((previous) => new Map(previous).set(index, correct ? "correct" : "incorrect"));
  }

  function submitExam() {
    setSubmitting(false);
    setOutcomes(new Map(items.map(({ question }, itemIndex) => {
      const answer = selections.get(itemIndex);
      const grade = !answer?.length ? "skipped" : isCorrectAnswer(question, answer) ? "correct" : "incorrect";
      return [itemIndex, grade];
    })));
    setComplete(true);
  }

  function backToResults() {
    setReturnedFrom(reviewPosition);
    setReviewPosition(undefined);
  }

  if (complete && reviewPosition === undefined) {
    return <QuizResults
      session={session}
      outcomes={outcomes}
      selections={selections}
      flags={flags}
      reviewedIndex={returnedFrom}
      practiceDetailed={practiceDetailed}
      onPracticeDetails={setPracticeDetailed}
      onReview={setReviewPosition}
      onRetake={onRetake}
    />;
  }

  if (!item) return <p role="alert">Could not open this question.</p>;

  const reviewNavigation = complete && (
    <nav className="question-navigation result-review-navigation" aria-label="Result review navigation">
      <button className="secondary" disabled={index === 0} onClick={() => jump(index - 1)}>Previous question</button>
      <button className="secondary" onClick={backToResults}>{exam ? "Back to results" : "Back to summary"}</button>
      <button className="primary" disabled={index === total - 1} onClick={() => jump(index + 1)}>Next question</button>
    </nav>
  );
  const examNavigation = exam && !complete && (
    <nav className="question-navigation" aria-label="Question navigation">
      <button className="secondary" disabled={index === 0} onClick={() => jump(index - 1)}>Previous</button>
      {index < total - 1 ? (
        <button className="primary" onClick={() => jump(index + 1)}>Next question</button>
      ) : (
        <button className="primary" onClick={(event) => requestExamReview(event.currentTarget)}>Review and submit</button>
      )}
    </nav>
  );
  const question = (
    <QuestionCard
      key={index}
      item={item}
      position={index}
      total={total}
      exam={exam}
      selected={selected}
      outcome={outcome}
      locked={Boolean(outcome) || expired || complete}
      onChoice={choose}
      panelRef={questionPanel}
      feedbackRef={feedbackHeading}
      flag={exam && !complete ? (
        <button className="secondary exam-flag" aria-pressed={flags.has(index)} disabled={expired} onClick={toggleFlag}>
          Flag question
        </button>
      ) : undefined}
    >{reviewNavigation}{examNavigation}</QuestionCard>
  );

  if (exam) {
    return <>
      <ExamHeader title={title} seconds={complete ? undefined : seconds} />
      {expired && !complete && (
        <div className="exam-time-up">
          <p>Time is up. Your answers are locked.</p>
          <button className="primary" ref={expiredTrigger} onClick={(event) => requestExamReview(event.currentTarget)}>
            Review and submit
          </button>
        </div>
      )}
      {complete ? question : (
        <div className="exam-grid">
          {question}
          <ExamNavigator
            position={index}
            total={total}
            selections={selections}
            flags={flags}
            onJump={jump}
            onReview={requestExamReview}
          />
        </div>
      )}
      {submitting && !leaving && <ExamSubmission
        expired={expired}
        total={total}
        selections={selections}
        flags={flags}
        onCancel={() => {
          setSubmitting(false);
          (expired ? expiredTrigger : reviewTrigger).current?.focus();
        }}
        onJump={(next) => {
          setSubmitting(false);
          jump(next);
        }}
        onSubmit={submitExam}
      />}
    </>;
  }

  return (
    <>
      <h1>{title}</h1>
      {mixed && <p className="result-context">{item.quiz.quiz.title}</p>}
      {question}
      {!complete && <>
        <nav className="question-navigation" aria-label="Question navigation">
          <button className="secondary" disabled={index === 0} onClick={() => jump(index - 1)}>Previous</button>
          <div className="practice-question-actions">
            {!outcome ? (
              <button className="primary" disabled={!selected.length} onClick={submitAnswer}>Submit answer</button>
            ) : index < total - 1 ? (
              <button className="primary" onClick={() => jump(index + 1)}>Next question</button>
            ) : (
              <button className="primary" onClick={() => setComplete(true)}>View summary</button>
            )}
          </div>
        </nav>
        <p className="review-note">Reloading or closing this tab clears your attempt.</p>
      </>}
    </>
  );
}
