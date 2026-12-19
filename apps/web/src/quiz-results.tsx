import type { ApprovedQuestion, PublishedQuizPackage, SourceFile, SourceRoot } from "@quiz/core";
import { useEffect, useId, useRef } from "react";

export interface SubmittedAnswer {
  readonly questionId: string;
  readonly selectedChoiceIds: readonly string[];
  readonly correct: boolean;
}

interface QuizResultsProps {
  quiz: PublishedQuizPackage;
  answers: readonly SubmittedAnswer[];
}

interface ResultDetailProps {
  question: ApprovedQuestion;
  answer: SubmittedAnswer;
  sources: ReadonlyMap<string, SourceFile>;
  roots: ReadonlyMap<string, SourceRoot>;
}

function ResultDetail({ question, answer, sources, roots }: ResultDetailProps) {
  const choices = new Map(question.choices.map((choice) => [choice.id, choice.text]));

  return (
    <details className="result-detail" open={!answer.correct}>
      <summary>
        <strong>{answer.correct ? "Correct" : "Incorrect"}</strong>
        <span>{question.prompt}</span>
      </summary>
      <div className="result-detail-content">
        <div className="result-answers">
          <section>
            <h3>Your answer</h3>
            {answer.selectedChoiceIds.length ? (
              <ul>{answer.selectedChoiceIds.map((id) => <li key={id}>{choices.get(id)}</li>)}</ul>
            ) : (
              <p>Not answered</p>
            )}
          </section>
          <section>
            <h3>Correct answer</h3>
            <ul>{question.correctChoiceIds.map((id) => <li key={id}>{choices.get(id)}</li>)}</ul>
          </section>
        </div>
        <section>
          <h3>Explanation</h3>
          <p>{question.explanation}</p>
        </section>
        <section className="result-evidence">
          <h3>Source evidence</h3>
          <p>Freshness unchecked. Open the original document outside this app.</p>
          <ul>
            {question.sourceRefs.map((reference, index) => {
              const source = sources.get(reference.sourceFileId);
              if (!source) return null;
              const root = roots.get(source.rootId);
              const path = root ? `${root.path.replace(/\/+$/, "")}/${source.path}` : source.path;
              return (
                <li key={index}>
                  <p><code>{path}</code></p>
                  {reference.heading && <p>Heading: {reference.heading}</p>}
                  {reference.lineStart !== undefined && (
                    <p>
                      {reference.lineStart === reference.lineEnd
                        ? `Line ${reference.lineStart}`
                        : `Lines ${reference.lineStart}–${reference.lineEnd}`}
                    </p>
                  )}
                  <p>Recorded version: <code>{reference.sourceVersion}</code></p>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </details>
  );
}

export function QuizResults({ quiz, answers }: QuizResultsProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const scoreId = useId();
  useEffect(() => { heading.current?.focus(); }, []);

  const { title, contentVersion, questionIds } = quiz.quiz;
  const correct = answers.filter((answer) => answer.correct).length;
  const questions = new Map(quiz.questions.map((question) => [question.id, question]));
  const answersById = new Map(answers.map((answer) => [answer.questionId, answer]));
  const sources = new Map(quiz.sourceFiles.map((source) => [source.id, source]));
  const roots = new Map(quiz.sourceSet.roots.map((root) => [root.id, root]));

  return (
    <div className="quiz-results">
      <h1 ref={heading} tabIndex={-1} aria-describedby={scoreId}>Quiz results</h1>
      <p className="result-context">{title} · {quiz.topic.product} · {quiz.topic.audience} · Version {contentVersion}</p>
      <p className="result-score" id={scoreId}><strong>{correct} of {questionIds.length}</strong> questions correct</p>
      <p>Practice result · This attempt is not saved</p>
      <h2>Review your answers</h2>
      {questionIds.map((id) => {
        const question = questions.get(id);
        const answer = answersById.get(id);
        if (!question || !answer) return null;
        return <ResultDetail key={id} question={question} answer={answer} sources={sources} roots={roots} />;
      })}
    </div>
  );
}
