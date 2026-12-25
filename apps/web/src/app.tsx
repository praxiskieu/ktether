import type { PublishedQuizPackage, QuizSummary } from "@quiz/core";
import { useEffect, useRef, useState } from "react";
import { PracticeDialog } from "./practice-dialog.js";
import { questionCount, quickPracticePlan, type PracticePlan, type PracticeSession } from "./practice-plan.js";
import { QuizAttempt } from "./quiz-attempt.js";

const cataloguePath = "/api/v1/quizzes";

type Catalogue =
  | { status: "loading" | "error" }
  | { status: "ready"; quizzes: QuizSummary[] };

type PracticeRequest =
  | { status: "idle" }
  | { status: "loading" | "error"; plan: PracticePlan }
  | { status: "missing" | "changed" };

class CatalogueChanged extends Error {}
class QuizMissing extends Error {}

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [catalogueRequest, setCatalogueRequest] = useState(0);
  const [request, setRequest] = useState<PracticeRequest>({ status: "idle" });
  const [customOpen, setCustomOpen] = useState(false);
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [attemptNumber, setAttemptNumber] = useState(0);
  const main = useRef<HTMLElement>(null);
  const opening = useRef<AbortController | null>(null);
  const customTrigger = useRef<HTMLButtonElement>(null);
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
  }, [session, attemptNumber, request.status, catalogueRequest]);

  function reloadCatalogue() {
    moved.current = true;
    opening.current?.abort();
    opening.current = null;
    setSession(null);
    setCustomOpen(false);
    setRequest({ status: "idle" });
    setCatalogue({ status: "loading" });
    setCatalogueRequest((requestId) => requestId + 1);
  }

  async function startPractice(plan: PracticePlan) {
    if (opening.current) return;
    setCustomOpen(false);
    const controller = new AbortController();
    opening.current = controller;
    setRequest({ status: "loading", plan });

    try {
      const groups = await Promise.all(plan.allocations.map(async ({ quiz: summary, count }) => {
        const response = await fetch(`${cataloguePath}/${encodeURIComponent(summary.id)}`, { signal: controller.signal });
        if (response.status === 404) throw new QuizMissing();
        if (!response.ok) throw new Error("Quiz request failed.");
        const quiz: PublishedQuizPackage = await response.json();
        if (quiz.quiz.id !== summary.id || quiz.quiz.contentVersion !== summary.contentVersion
          || quiz.quiz.questionIds.length !== summary.questionCount) throw new CatalogueChanged();
        const questions = new Map(quiz.questions.map((question) => [question.id, question]));
        return quiz.quiz.questionIds.slice(0, count).map((id) => {
          const question = questions.get(id);
          if (!question) throw new Error("Question missing from package.");
          return { quiz, question };
        });
      }));
      if (controller.signal.aborted) return;
      moved.current = true;
      setSession({ title: plan.title, mixed: groups.length > 1, items: groups.flat() });
      setRequest({ status: "idle" });
    } catch (error) {
      if (!controller.signal.aborted) {
        moved.current = true;
        if (error instanceof QuizMissing) setRequest({ status: "missing" });
        else if (error instanceof CatalogueChanged) setRequest({ status: "changed" });
        else setRequest({ status: "error", plan });
      }
    } finally {
      controller.abort();
      if (opening.current === controller) opening.current = null;
    }
  }

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner">Ktether</div>
      </header>
      <main ref={main} id="main" className={session ? "page question-layout" : "page"} tabIndex={-1}>
        {!session && <h1>Practice quizzes</h1>}
        {request.status === "loading" && <p role="status">Loading quiz…</p>}
        {request.status === "error" && (
          <div className="load-status">
            <p role="alert">Could not open the quiz.</p>
            <button className="primary" onClick={() => void startPractice(request.plan)}>Try again</button>
          </div>
        )}
        {(request.status === "missing" || request.status === "changed") && (
          <div className="load-status">
            <p role="alert">{request.status === "missing"
              ? "A selected quiz is no longer available."
              : "The catalogue changed while setting up practice."}</p>
            <button className="primary" onClick={reloadCatalogue}>Return to quiz list</button>
          </div>
        )}
        {session ? (
          <QuizAttempt
            key={attemptNumber}
            session={session}
            onBack={reloadCatalogue}
            onRetake={() => setAttemptNumber((number) => number + 1)}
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
            {catalogue.status === "ready" && request.status !== "missing" && request.status !== "changed" && (
              catalogue.quizzes.length === 0 ? (
                <div className="load-status">
                  <p>No quizzes available. Export a reviewed quiz to add it to the catalogue.</p>
                  <button className="primary" onClick={reloadCatalogue}>Reload catalogue</button>
                </div>
              ) : (
                <>
                  <div className="practice-actions">
                    <button
                      className="primary"
                      disabled={request.status === "loading"}
                      onClick={() => void startPractice(quickPracticePlan(catalogue.quizzes, "All topics"))}
                    >Practice all topics</button>
                    <button
                      ref={customTrigger}
                      className="secondary"
                      disabled={request.status === "loading"}
                      onClick={() => setCustomOpen(true)}
                    >Custom practice</button>
                  </div>
                  <ul className="quiz-list" aria-label="Available topics">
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
                          className="secondary topic-practice"
                          aria-label={`Practice ${quiz.title}`}
                          disabled={request.status === "loading"}
                          onClick={() => void startPractice(quickPracticePlan([quiz], quiz.title))}
                        >
                          Practice
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="review-note">Reviewed means a human review was recorded. Reviewer identity and source freshness are unchecked.</p>
                  {customOpen && (
                    <PracticeDialog
                      quizzes={catalogue.quizzes}
                      onStart={(plan) => void startPractice(plan)}
                      onCancel={() => {
                        setCustomOpen(false);
                        customTrigger.current?.focus();
                      }}
                    />
                  )}
                </>
              )
            )}
          </>
        )}
      </main>
    </>
  );
}
