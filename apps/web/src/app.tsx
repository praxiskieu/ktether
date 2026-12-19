import type { PublishedQuizPackage, QuizSummary } from "@quiz/core";
import { useEffect, useRef, useState } from "react";

const cataloguePath = "/api/v1/quizzes";

type Catalogue =
  | { status: "loading" | "error" }
  | { status: "ready"; quizzes: QuizSummary[] };

type Selection =
  | { status: "idle" | "error" }
  | { status: "loading"; quizId: string }
  | { status: "ready"; quiz: PublishedQuizPackage };

async function readJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Quiz API request failed.");
  return response.json();
}

function questionCount(count: number) {
  return `${count} ${count === 1 ? "question" : "questions"}`;
}

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [selection, setSelection] = useState<Selection>({ status: "idle" });
  const main = useRef<HTMLElement>(null);
  const opening = useRef(false);
  const openedQuiz = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void readJson<QuizSummary[]>(cataloguePath, controller.signal).then(
      (quizzes) => setCatalogue({ status: "ready", quizzes }),
      () => {
        if (!controller.signal.aborted) setCatalogue({ status: "error" });
      },
    );
    return () => controller.abort();
  }, []);

  const activeQuiz = selection.status === "ready" ? selection.quiz : null;
  useEffect(() => {
    if (openedQuiz.current) main.current?.focus();
  }, [activeQuiz]);

  async function startQuiz(id: string) {
    if (opening.current) return;
    opening.current = true;
    setSelection({ status: "loading", quizId: id });
    try {
      const quiz = await readJson<PublishedQuizPackage>(`${cataloguePath}/${encodeURIComponent(id)}`);
      openedQuiz.current = true;
      setSelection({ status: "ready", quiz });
    } catch {
      setSelection({ status: "error" });
    } finally {
      opening.current = false;
    }
  }

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">Quiz</div>
      </header>
      <main ref={main} id="main" className={activeQuiz ? "page question-layout" : "page"} tabIndex={-1}>
        {activeQuiz ? (
          <>
            <button className="text-action" onClick={() => setSelection({ status: "idle" })}>All quizzes</button>
            <h1>{activeQuiz.quiz.title}</h1>
            <p>Loaded version {activeQuiz.quiz.contentVersion} · {questionCount(activeQuiz.questions.length)}</p>
          </>
        ) : (
          <>
            <h1>Practice quizzes</h1>
            {catalogue.status === "loading" && <p role="status">Loading quizzes…</p>}
            {catalogue.status === "error" && <p role="alert">Could not load the quiz catalogue. Reload to try again.</p>}
            {catalogue.status === "ready" && (
              catalogue.quizzes.length === 0 ? (
                <p>No quizzes available. Export a reviewed quiz, then reload this page.</p>
              ) : (
                <>
                  {selection.status === "error" && <p role="alert">Could not open the quiz. Try again or reload the catalogue.</p>}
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
                          disabled={selection.status === "loading"}
                          onClick={() => void startQuiz(quiz.id)}
                        >
                          {selection.status === "loading" && selection.quizId === quiz.id ? "Loading…" : "Start quiz"}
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
