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

  const selected = selections.get(question.id)?.[0];

  return (
    <>
      <h1>{title}</h1>
      <section className="question-panel" aria-labelledby={progressId} ref={questionPanel} tabIndex={-1}>
        <p className="question-progress" id={progressId}>Question {position + 1} of {questionIds.length}</p>
        {question.type === "single_answer" ? (
          <>
            <p className="question-type">Single answer</p>
            <fieldset className="answer-fieldset" aria-describedby={hintId}>
              <legend className="question-prompt">{question.prompt}</legend>
              <p className="answer-hint" id={hintId}>Choose one answer.</p>
              {question.choices.map((choice) => (
                <label className="answer-row" key={choice.id}>
                  <input
                    type="radio"
                    name={groupId}
                    value={choice.id}
                    checked={selected === choice.id}
                    onChange={() => setSelections((previous) => new Map(previous).set(question.id, [choice.id]))}
                  />
                  <span>{choice.text}</span>
                </label>
              ))}
            </fieldset>
          </>
        ) : (
          <>
            <p className="question-type">Multiple answer</p>
            <h2 className="question-prompt">{question.prompt}</h2>
            <p className="answer-hint">Multiple-answer questions will be playable in a later update.</p>
          </>
        )}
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
