import type { PublishedQuizPackage } from "@quiz/core";
import { useEffect, useId, useRef, useState } from "react";

interface QuizAttemptProps {
  quiz: PublishedQuizPackage;
}

export function QuizAttempt({ quiz }: QuizAttemptProps) {
  const [position, setPosition] = useState(0);
  const [selections, setSelections] = useState<ReadonlyMap<string, readonly string[]>>(() => new Map());
  const questionPanel = useRef<HTMLElement>(null);
  const hasNavigated = useRef(false);
  const groupId = useId();
  const progressId = `${groupId}-progress`;
  const hintId = `${groupId}-hint`;
  const { questionIds, title } = quiz.quiz;
  const question = quiz.questions.find(({ id }) => id === questionIds[position]);

  useEffect(() => {
    if (hasNavigated.current) questionPanel.current?.focus();
  }, [position]);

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

  return (
    <>
      <h1>{title}</h1>
      <section className="question-panel" aria-labelledby={progressId} ref={questionPanel} tabIndex={-1}>
        <p className="question-progress" id={progressId}>Question {position + 1} of {questionIds.length}</p>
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
      {questionIds.length > 1 && (
        <nav className="question-navigation" aria-label="Question navigation">
          <button className="secondary" disabled={position === 0} onClick={() => navigate(-1)}>Previous</button>
          {position < questionIds.length - 1 && (
            <button className="primary" onClick={() => navigate(1)}>Next</button>
          )}
        </nav>
      )}
    </>
  );
}
