import type { QuizSummary } from "@quiz/core";
import { useId, useRef, useState, type ReactNode } from "react";
import { OutcomeMark } from "./question-card.js";
import { questionCount, type QuizMode } from "./practice-plan.js";

interface CatalogueStateProps {
  kind: "loading" | "empty" | "error" | "no-results";
  title: string;
  description?: string;
  action?: ReactNode;
}

export function CatalogueState({ kind, title, description, action }: CatalogueStateProps) {
  const role = kind === "loading" ? "status" : kind === "error" ? "alert" : undefined;
  return (
    <section className="catalogue-state surface" data-state={kind}>
      <span className="catalogue-state-icon" aria-hidden="true">
        {kind === "error" && <OutcomeMark outcome="incorrect" />}
      </span>
      <div role={role}>
        {kind === "no-results" ? <h2>{title}</h2> : <h1>{title}</h1>}
        {description && <p>{description}</p>}
      </div>
      {action}
    </section>
  );
}

interface QuizCatalogueProps {
  quizzes: readonly QuizSummary[];
  onStart: (quiz: QuizSummary, mode: QuizMode) => void;
}

const topicIcons = ["rollback", "handoff", "retry"] as const;

export function QuizCatalogue({ quizzes, onStart }: QuizCatalogueProps) {
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const resultsId = useId();
  const query = search.trim().toLowerCase();
  const matches = quizzes.map((quiz, index) => ({ quiz, icon: topicIcons[index % topicIcons.length] }))
    .filter(({ quiz }) => [quiz.title, quiz.product, quiz.audience, quiz.learningGoal].join(" ").toLowerCase().includes(query));

  function clearSearch() {
    setSearch("");
    input.current?.focus();
  }

  return (
    <>
      <div className="catalogue-intro">
        <h1>Practice what matters</h1>
        <p>Explore reviewed quizzes and learn at your own pace.</p>
      </div>
      <div className="catalogue-search-row">
        <div className="catalogue-search-box">
          <input
            ref={input}
            className="catalogue-search"
            type="search"
            placeholder="Search topics, systems, or skills…"
            aria-label="Search topics, systems, or skills"
            aria-controls={resultsId}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </div>
        <p className="catalogue-count" role="status">{matches.length} {matches.length === 1 ? "topic" : "topics"}</p>
      </div>
      <div id={resultsId} className="catalogue-results">
        {matches.length ? (
          <>
            <ul className="quiz-list" aria-label="Available topics">
              {matches.map(({ quiz, icon }) => (
                <li className="quiz-row" key={quiz.id}>
                  <span className={`topic-icon topic-icon-${icon}`} aria-hidden="true" />
                  <div className="topic-description">
                    <h2>{quiz.title}</h2>
                    <p>{quiz.learningGoal}</p>
                    <p className="quiz-meta">
                      <span>{questionCount(quiz.questionCount)}</span><span className="reviewed-badge">Reviewed</span>
                    </p>
                  </div>
                  <div className="topic-actions">
                    <button type="button" className="secondary topic-practice" aria-label={`Practice ${quiz.title}`}
                      onClick={() => onStart(quiz, "practice")}>Practice</button>
                    <button type="button" className="primary topic-exam" aria-label={`Exam for ${quiz.title}`}
                      onClick={() => onStart(quiz, "exam")}>Exam</button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="review-note">Reviewed means a human review was recorded. Reviewer identity and source freshness are unchecked.</p>
          </>
        ) : (
          <CatalogueState kind="no-results" title="No topics match your search."
            action={<button type="button" className="primary" onClick={clearSearch}>Clear search</button>} />
        )}
      </div>
    </>
  );
}
