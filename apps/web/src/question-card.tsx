import { useId, type ReactNode, type Ref } from "react";
import type { PracticeQuestion } from "./practice-plan.js";

export const outcomeLabels = { correct: "Correct", incorrect: "Incorrect", skipped: "Skipped" };
export type AnswerOutcome = keyof typeof outcomeLabels;

const answerCountWords = ["one", "two", "three", "four", "five"];

export function OutcomeMark({ outcome }: { outcome: AnswerOutcome }) {
  return <span className="outcome-mark" data-outcome={outcome} aria-hidden="true" />;
}

interface QuestionCardProps {
  item: PracticeQuestion;
  position: number;
  total: number;
  exam: boolean;
  selected: readonly string[];
  outcome?: AnswerOutcome;
  locked: boolean;
  onChoice: (id: string, checked: boolean) => void;
  panelRef: Ref<HTMLElement>;
  feedbackRef: Ref<HTMLHeadingElement>;
  flag?: ReactNode;
  children?: ReactNode;
}

export function QuestionCard({
  item, position, total, exam, selected, outcome, locked, onChoice, panelRef, feedbackRef, flag, children,
}: QuestionCardProps) {
  const id = useId();
  const { question, quiz } = item;
  const single = question.type === "single_answer";
  const answerCount = question.correctChoiceIds.length;
  const hint = single ? "Choose one answer." : `Choose ${answerCountWords[answerCount - 1] ?? answerCount} answers.`;

  return (
    <section
      className={`question-panel ${exam ? "exam-question" : "practice-question-panel"}`}
      aria-labelledby={`${id}-position ${id}-prompt`}
      ref={panelRef}
      tabIndex={-1}
    >
      <div className={exam ? "exam-question-meta" : "practice-position-line"}>
        <span className="exam-position" id={`${id}-position`}>Question {position + 1} of {total}</span>
        {!exam && <span className="question-id">ID: {question.id}</span>}
        {flag}
      </div>
      {exam && <p className="question-type">
        {quiz.quiz.title}{outcome && <> · <span className="question-id">{question.id}</span></>}
      </p>}
      <fieldset className="answer-fieldset" disabled={locked} aria-describedby={locked ? undefined : `${id}-hint`}>
        <legend className="question-prompt" id={`${id}-prompt`}>{question.prompt}</legend>
        {!locked && <p className="answer-hint" id={`${id}-hint`}>{hint}</p>}
        {outcome && <>
          <span id={`${id}-correct-choice`} hidden>Correct choice.</span>
          <span id={`${id}-incorrect-choice`} hidden>Incorrect choice.</span>
        </>}
        {question.choices.map((choice, index) => {
          const checked = selected.includes(choice.id);
          const correctChoice = Boolean(outcome) && question.correctChoiceIds.includes(choice.id);
          const incorrectChoice = Boolean(outcome) && checked && !correctChoice;
          const grade = correctChoice ? "correct" : incorrectChoice ? "incorrect" : undefined;
          return (
            <label className={grade ? `answer-row answer-${grade}` : "answer-row"} key={choice.id}>
              <input
                type={single ? "radio" : "checkbox"}
                name={id}
                value={choice.id}
                checked={checked}
                aria-describedby={grade ? `${id}-${grade}-choice` : undefined}
                onChange={(event) => onChoice(choice.id, event.currentTarget.checked)}
              />
              <span className={exam ? "exam-choice" : undefined}>
                {exam && <span className="choice-letter" aria-hidden="true">{index < 26 ? String.fromCharCode(65 + index) : index + 1}.</span>}
                <span>{choice.text}</span>
              </span>
              {grade && <OutcomeMark outcome={grade} />}
            </label>
          );
        })}
      </fieldset>
      {outcome && (
        <section className={`answer-feedback answer-${outcome}`} aria-labelledby={`${id}-outcome`}>
          <h2 id={`${id}-outcome`} ref={feedbackRef} tabIndex={-1} aria-describedby={`${id}-explanation`}>
            <OutcomeMark outcome={outcome} />{outcomeLabels[outcome]}
          </h2>
          {outcome === "skipped" && <p>This question was unanswered.</p>}
          <h3>Explanation</h3>
          <p id={`${id}-explanation`}>{question.explanation}</p>
          <details className="result-evidence">
            <summary>Source evidence</summary>
            <p>Freshness unchecked. Open the original document outside this app.</p>
            <ul>
              {question.sourceRefs.map((reference, index) => {
                const source = quiz.sourceFiles.find(({ id: sourceId }) => sourceId === reference.sourceFileId);
                if (!source) return null;
                const root = quiz.sourceSet.roots.find(({ id: rootId }) => rootId === source.rootId);
                const path = root ? `${root.path.replace(/\/+$/, "")}/${source.path}` : source.path;
                return (
                  <li key={index}>
                    <p><code>{path}</code></p>
                    {reference.heading && <p>Heading: {reference.heading}</p>}
                    {reference.lineStart !== undefined && (
                      <p>{reference.lineStart === reference.lineEnd
                        ? `Line ${reference.lineStart}` : `Lines ${reference.lineStart}–${reference.lineEnd}`}</p>
                    )}
                    <p>Recorded version: <code>{reference.sourceVersion}</code></p>
                  </li>
                );
              })}
            </ul>
          </details>
        </section>
      )}
      {children}
    </section>
  );
}
