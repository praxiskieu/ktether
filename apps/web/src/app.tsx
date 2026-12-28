import type { PublishedQuizPackage, QuizSummary } from "@quiz/core";
import { useEffect, useRef, useState } from "react";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { PracticeDialog } from "./practice-dialog.js";
import { questionCount, quickPracticePlan, type PracticePlan, type PracticeSession, type QuizMode } from "./practice-plan.js";
import { QuizAttempt } from "./quiz-attempt.js";

const cataloguePath = "/api/v1/quizzes";

type Catalogue =
  | { status: "loading" | "error" }
  | { status: "ready"; quizzes: QuizSummary[] };

type PracticeRequest =
  | { status: "idle" }
  | { status: "loading" | "error"; plan: PracticePlan }
  | { status: "missing" | "changed" };

interface Navigation {
  trigger: HTMLButtonElement;
  destination: () => void;
}

class CatalogueChanged extends Error {}
class QuizMissing extends Error {}

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [catalogueRequest, setCatalogueRequest] = useState(0);
  const [request, setRequest] = useState<PracticeRequest>({ status: "idle" });
  const [setup, setSetup] = useState<{ mode: QuizMode; trigger: HTMLButtonElement } | null>(null);
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [attemptNumber, setAttemptNumber] = useState(0);
  const [protectAttempt, setProtectAttempt] = useState(false);
  const [leave, setLeave] = useState<Navigation | null>(null);
  const main = useRef<HTMLElement>(null);
  const opening = useRef<AbortController | null>(null);
  const moved = useRef(false);

  const quizzes = catalogue.status === "ready" ? catalogue.quizzes : [];
  const needsReload = request.status === "missing" || request.status === "changed";
  const canStart = quizzes.length > 0 && !needsReload && request.status !== "loading";

  useEffect(() => {
    const controller = new AbortController();

    async function loadCatalogue() {
      try {
        const response = await fetch(cataloguePath, { signal: controller.signal });
        if (!response.ok) throw new Error("Catalogue request failed.");
        const summaries: QuizSummary[] = await response.json();
        if (!controller.signal.aborted) setCatalogue({ status: "ready", quizzes: summaries });
      } catch {
        if (!controller.signal.aborted) setCatalogue({ status: "error" });
      }
    }

    void loadCatalogue();
    return () => controller.abort();
  }, [catalogueRequest]);

  useEffect(() => () => opening.current?.abort(), []);

  useEffect(() => {
    if (moved.current && !session && !setup) {
      moved.current = false;
      main.current?.focus();
    }
  }, [session, setup, request.status, catalogueRequest]);

  function reloadCatalogue() {
    moved.current = true;
    opening.current?.abort();
    opening.current = null;
    setSession(null);
    setProtectAttempt(false);
    setSetup(null);
    setRequest({ status: "idle" });
    setCatalogue({ status: "loading" });
    setCatalogueRequest((requestId) => requestId + 1);
  }

  function navigate(trigger: HTMLButtonElement, destination: () => void) {
    if (protectAttempt) {
      setLeave({ trigger, destination });
      return;
    }
    destination();
  }

  function openSetup(trigger: HTMLButtonElement, mode: QuizMode) {
    navigate(trigger, () => {
      setSession(null);
      setProtectAttempt(false);
      setRequest({ status: "idle" });
      setSetup({ mode, trigger });
    });
  }

  async function startPractice(plan: PracticePlan) {
    if (opening.current) return;
    setSetup(null);
    setSession(null);
    setProtectAttempt(false);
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
      setSession({ title: plan.title, mode: plan.mode, mixed: groups.length > 1, items: groups.flat() });
      setProtectAttempt(plan.mode === "exam");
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

  const pageLayout = session?.mode === "exam" ? " exam-workspace" : session ? " question-layout" : "";

  return (
    <div className={session?.mode === "exam" ? "learner-shell exam-screen" : "learner-shell"}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="site-header">
        <div className="site-header-inner learner-header-inner">
          <button type="button" className="brand-home" aria-label="Ktether home" onClick={(event) => navigate(event.currentTarget, reloadCatalogue)}>
            Ktether
          </button>
          <nav className="primary-nav" aria-label="Main navigation">
            <button aria-current={!session ? "page" : undefined} onClick={(event) => navigate(event.currentTarget, reloadCatalogue)}>Home</button>
            <button
              aria-label="Practice all topics"
              disabled={!canStart}
              onClick={(event) => navigate(event.currentTarget, () => void startPractice(quickPracticePlan(quizzes, "All topics")))}
            ><span className="nav-full">Practice all topics</span><span className="nav-short" aria-hidden="true">Practice all</span></button>
            <button
              aria-label="Custom practice"
              aria-haspopup="dialog"
              disabled={!canStart}
              onClick={(event) => openSetup(event.currentTarget, "practice")}
            ><span className="nav-full">Custom practice</span><span className="nav-short" aria-hidden="true">Custom</span></button>
            <button className="nav-exam" aria-haspopup="dialog" disabled={!canStart} onClick={(event) => openSetup(event.currentTarget, "exam")}>
              Start exam
            </button>
          </nav>
        </div>
      </header>
      <main ref={main} id="main" className={`page${pageLayout}`} tabIndex={-1}>
        {!session && <h1>Practice quizzes</h1>}
        {request.status === "loading" && <p role="status">Loading quiz…</p>}
        {request.status === "error" && (
          <div className="load-status">
            <p role="alert">Could not open the quiz.</p>
            <button className="primary" onClick={() => void startPractice(request.plan)}>Try again</button>
          </div>
        )}
        {needsReload && (
          <div className="load-status">
            <p role="alert">{request.status === "missing"
              ? "A selected quiz is no longer available."
              : "The catalogue changed while setting up this session."}</p>
            <button className="primary" onClick={reloadCatalogue}>Return to quiz list</button>
          </div>
        )}
        {session ? (
          <QuizAttempt
            key={attemptNumber}
            session={session}
            leaving={leave !== null}
            onProtect={setProtectAttempt}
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
            {catalogue.status === "ready" && !needsReload && (
              quizzes.length === 0 ? (
                <div className="load-status">
                  <p>No quizzes available. Export a reviewed quiz to add it to the catalogue.</p>
                  <button className="primary" onClick={reloadCatalogue}>Reload catalogue</button>
                </div>
              ) : (
                <>
                  <ul className="quiz-list" aria-label="Available topics">
                    {quizzes.map((quiz) => (
                      <li className="quiz-row" key={quiz.id}>
                        <div>
                          <h2>{quiz.title}</h2>
                          <p>{quiz.learningGoal}</p>
                          <p className="quiz-meta">
                            {quiz.product} · {quiz.audience} · {questionCount(quiz.questionCount)} · Reviewed
                          </p>
                        </div>
                        <div className="topic-actions">
                          <button
                            className="secondary topic-practice"
                            aria-label={`Practice ${quiz.title}`}
                            disabled={!canStart}
                            onClick={() => void startPractice(quickPracticePlan([quiz], quiz.title))}
                          >Practice</button>
                          <button
                            className="secondary topic-exam"
                            aria-label={`Exam for ${quiz.title}`}
                            disabled={!canStart}
                            onClick={() => void startPractice(quickPracticePlan([quiz], `${quiz.title} exam`, "exam"))}
                          >Exam</button>
                        </div>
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
      {setup && <PracticeDialog
        quizzes={quizzes}
        mode={setup.mode}
        onStart={(plan) => void startPractice(plan)}
        onCancel={() => {
          setSetup(null);
          setup.trigger.focus({ preventScroll: true });
        }}
      />}
      {leave && <ConfirmationDialog
        title="Leave this attempt?"
        message="Your answers will be cleared."
        confirmLabel="Leave quiz"
        onCancel={() => {
          setLeave(null);
          leave.trigger.focus({ preventScroll: true });
        }}
        onConfirm={() => {
          setLeave(null);
          leave.destination();
        }}
      />}
    </div>
  );
}
