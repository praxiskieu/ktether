import type { PublishedQuizPackage, QuizSummary } from "@quiz/core";
import { useEffect, useRef, useState } from "react";
import { QuizAttempt } from "./quiz-attempt.js";

const cataloguePath = "/api/v1/quizzes";

type Catalogue =
  | { status: "loading" | "error" }
  | { status: "ready"; quizzes: QuizSummary[] };

type QuizRequest =
  | { status: "idle" }
  | { status: "loading" | "error" | "missing"; quizId: string };

function questionCount(count: number) {
  return `${count} ${count === 1 ? "question" : "questions"}`;
}

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [catalogueRequest, setCatalogueRequest] = useState(0);
  const [request, setRequest] = useState<QuizRequest>({ status: "idle" });
  const [attempt, setAttempt] = useState<{ quiz: PublishedQuizPackage; key: number } | null>(null);
  const main = useRef<HTMLElement>(null);
  const opening = useRef<AbortController | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCatalogue() {
      try {
        const response = await fetch(cataloguePath, { signal: controller.signal });
        if (!response.ok) throw new Error("Catalogue request failed.");
        const quizzes: QuizSummary[] = await response.json();
        if (!controller.signal.aborted) setCatalogue({ status: "ready", quizzes });
      } catch {
        if (!controller.signal.aborted) setCatalogue({ status: "error" });
      }
    }

    void loadCatalogue();
    return () => controller.abort();
  }, [catalogueRequest]);

  useEffect(() => () => opening.current?.abort(), []);

  useEffect(() => {
    if (moved.current) main.current?.focus();
  }, [attempt, request.status, catalogueRequest]);

  function reloadCatalogue() {
    moved.current = true;
    opening.current?.abort();
    opening.current = null;
    setAttempt(null);
    setRequest({ status: "idle" });
    setCatalogue({ status: "loading" });
    setCatalogueRequest((requestId) => requestId + 1);
  }

  async function startQuiz(id: string) {
    if (opening.current) return;
    const controller = new AbortController();
    opening.current = controller;
    setRequest({ status: "loading", quizId: id });

    try {
      const response = await fetch(`${cataloguePath}/${encodeURIComponent(id)}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      moved.current = true;
      if (response.status === 404) {
        setRequest({ status: "missing", quizId: id });
        return;
      }
      if (!response.ok) throw new Error("Quiz request failed.");
      const quiz: PublishedQuizPackage = await response.json();
      if (controller.signal.aborted) return;
      setAttempt((previous) => ({ quiz, key: (previous?.key ?? 0) + 1 }));
      setRequest({ status: "idle" });
    } catch {
      if (!controller.signal.aborted) {
        moved.current = true;
        setRequest({ status: "error", quizId: id });
      }
    } finally {
      if (opening.current === controller) opening.current = null;
    }
  }

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">Ktether</div>
      </header>
      <main ref={main} id="main" className={attempt ? "page question-layout" : "page"} tabIndex={-1}>
        {!attempt && <h1>Practice quizzes</h1>}
        {request.status === "loading" && <p role="status">Loading quiz…</p>}
        {request.status === "error" && (
          <div className="load-status">
            <p role="alert">Could not open the quiz.</p>
            <button className="primary" onClick={() => void startQuiz(request.quizId)}>Try again</button>
          </div>
        )}
        {request.status === "missing" && (
          <div className="load-status">
            <p role="alert">This quiz is no longer available.</p>
            {!attempt && <button className="primary" onClick={reloadCatalogue}>Return to quiz list</button>}
          </div>
        )}
        {attempt ? (
          <QuizAttempt
            key={attempt.key}
            quiz={attempt.quiz}
            onBack={reloadCatalogue}
            onRetake={request.status === "idle" ? () => void startQuiz(attempt.quiz.quiz.id) : undefined}
          />
        ) : (
          <>
            {catalogue.status === "loading" && <p role="status">Loading quizzes…</p>}
            {catalogue.status === "error" && (
              <div className="load-status">
                <p role="alert">Could not load the quiz catalogue.</p>
                <button className="primary" onClick={reloadCatalogue}>Try again</button>
              </div>
            )}
            {catalogue.status === "ready" && request.status !== "missing" && (
              catalogue.quizzes.length === 0 ? (
                <div className="load-status">
                  <p>No quizzes available. Export a reviewed quiz to add it to the catalogue.</p>
                  <button className="primary" onClick={reloadCatalogue}>Reload catalogue</button>
                </div>
              ) : (
                <>
                  <ul className="quiz-list" aria-label="Available quizzes">
                    {catalogue.quizzes.map((quiz) => (
                      <li className="quiz-row" key={quiz.id}>
                        <div>
                          <h2>{quiz.title}</h2>
                          <p>{quiz.learningGoal}</p>
                          <p className="quiz-meta">
                            {quiz.product} · {quiz.audience} · {questionCount(quiz.questionCount)} · Reviewed
                          </p>
                        </div>
                        <button
                          className="primary"
                          aria-label={`Start quiz: ${quiz.title}`}
                          disabled={request.status === "loading"}
                          onClick={() => void startQuiz(quiz.id)}
                        >
                          Start quiz
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="review-note">Reviewed means a human review was recorded. Reviewer identity and source freshness are unchecked.</p>
                </>
              )
            )}
          </>
        )}
      </main>
    </>
  );
}
