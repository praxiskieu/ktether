import { isCorrectAnswer, type PublishedQuizPackage } from "@quiz/core";
import { useEffect, useId, useRef, useState } from "react";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { QuizResults, type SubmittedAnswer } from "./quiz-results.js";

interface QuizAttemptProps {
  quiz: PublishedQuizPackage;
  onBack: () => void;
  onRetake?: () => void;
}

export function QuizAttempt({ quiz, onBack, onRetake }: QuizAttemptProps) {
  const [position, setPosition] = useState(0);
  const [selections, setSelections] = useState<ReadonlyMap<string, readonly string[]>>(() => new Map());
  const [result, setResult] = useState<readonly SubmittedAnswer[] | null>(null);
  const [confirmation, setConfirmation] = useState<"leave" | "submit" | null>(null);
  const questionPanel = useRef<HTMLElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const hasNavigated = useRef(false);
  const groupId = useId();
  const progressId = `${groupId}-progress`;
  const hintId = `${groupId}-hint`;
  const { questionIds, title } = quiz.quiz;
  const total = questionIds.length;
  const answered = selections.size;
  const unanswered = total - answered;
  const question = quiz.questions.find(({ id }) => id === questionIds[position]);

  useEffect(() => {
    if (hasNavigated.current) questionPanel.current?.focus();
  }, [position]);

  if (result) {
    return (
      <>
        <button className="text-action" onClick={onBack}>All quizzes</button>
        <QuizResults quiz={quiz} answers={result} />
        {onRetake && <button className="primary retake-action" onClick={onRetake}>Try again</button>}
      </>
    );
  }

  if (!question) return <p role="alert">Could not open this question.</p>;

  function navigate(offset: number) {
    hasNavigated.current = true;
    setPosition((current) => Math.max(0, Math.min(current + offset, questionIds.length - 1)));
  }

  const questionId = question.id;
  const singleAnswer = question.type === "single_answer";
  const selected = selections.get(questionId) ?? [];

  function selectChoice(choiceId: string, checked: boolean) {
    setSelections((previous) => {
      if (singleAnswer) return new Map(previous).set(questionId, [choiceId]);

      const choices = new Set(previous.get(questionId));
      if (checked) choices.add(choiceId);
      else choices.delete(choiceId);

      const updated = new Map(previous);
      if (choices.size > 0) updated.set(questionId, [...choices]);
      else updated.delete(questionId);
      return updated;
    });
  }

  function confirmSubmission() {
    setConfirmation(null);
    setResult((previous) => previous ?? Object.freeze(quiz.questions.map((answer) => {
      const selectedChoiceIds = Object.freeze([...(selections.get(answer.id) ?? [])]);
      return Object.freeze({
        questionId: answer.id,
        selectedChoiceIds,
        correct: isCorrectAnswer(answer, selectedChoiceIds),
      });
    })));
  }

  return (
    <>
      <button
        ref={backButton}
        className="text-action"
        onClick={() => answered ? setConfirmation("leave") : onBack()}
      >
        All quizzes
      </button>
      <h1>{title}</h1>
      <section className="question-panel" aria-labelledby={progressId} ref={questionPanel} tabIndex={-1}>
        <progress className="attempt-progress" aria-label="Question progress" value={position + 1} max={total} />
        <div className="question-progress">
          <span id={progressId}>Question {position + 1} of {total}</span>
          <span aria-live="polite">{answered} of {total} answered</span>
        </div>
        <p className="question-type">{singleAnswer ? "Single answer" : "Multiple answer"}</p>
        <fieldset key={questionId} className="answer-fieldset" aria-describedby={hintId}>
          <legend className="question-prompt">{question.prompt}</legend>
          <p className="answer-hint" id={hintId}>
            {singleAnswer ? "Choose one answer." : "Select all that apply."}
          </p>
          {question.choices.map((choice) => (
            <label className="answer-row" key={choice.id}>
              <input
                type={singleAnswer ? "radio" : "checkbox"}
                name={groupId}
                value={choice.id}
                checked={selected.includes(choice.id)}
                onChange={(event) => selectChoice(choice.id, event.currentTarget.checked)}
              />
              <span>{choice.text}</span>
            </label>
          ))}
        </fieldset>
      </section>
      <nav className="question-navigation" aria-label="Question navigation">
        <button className="secondary" disabled={position === 0} onClick={() => navigate(-1)}>Previous</button>
        {position < total - 1 ? (
          <button className="primary" onClick={() => navigate(1)}>Next</button>
        ) : (
          <button ref={submitButton} className="primary" onClick={() => setConfirmation("submit")}>Submit quiz</button>
        )}
      </nav>
      <p className="review-note">Reloading or closing this tab clears your attempt.</p>
      {confirmation && (
        <ConfirmationDialog
          title={confirmation === "leave" ? "Leave this attempt?" : "Submit your quiz?"}
          message={confirmation === "leave"
            ? "Your selections will be cleared."
            : unanswered === 0
              ? "You have answered every question."
              : `${unanswered} unanswered ${unanswered === 1 ? "question" : "questions"} will count as incorrect.`}
          confirmLabel={confirmation === "leave" ? "Leave quiz" : "Submit quiz"}
          onCancel={() => {
            setConfirmation(null);
            (confirmation === "leave" ? backButton : submitButton).current?.focus();
          }}
          onConfirm={confirmation === "leave" ? onBack : confirmSubmission}
        />
      )}
    </>
  );
}
