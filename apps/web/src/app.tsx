import type { PublishedQuizPackage, QuizSummary } from "@quiz/core";
import { useEffect, useRef, useState } from "react";
import { ConfirmationDialog } from "./confirmation-dialog.js";
import { LearnerFooter, LearnerHeader } from "./learner-navigation.js";
import { PracticeDialog } from "./practice-dialog.js";
import { quickPracticePlan, type PracticePlan, type PracticeSession, type QuizMode } from "./practice-plan.js";
import { QuizAttempt } from "./quiz-attempt.js";
import { CatalogueState, QuizCatalogue } from "./quiz-catalogue.js";

const cataloguePath = "/api/v1/quizzes";

type Catalogue =
  | { status: "loading" | "error" }
  | { status: "ready"; quizzes: QuizSummary[] };

type PracticeRequest =
  | { status: "idle" }
  | { status: "loading" | "error"; plan: PracticePlan }
  | { status: "missing" | "changed" };

interface Navigation {
  trigger: HTMLElement;
  destination: () => void;
}

class CatalogueChanged extends Error {}
class QuizMissing extends Error {}

export function App() {
  const [catalogue, setCatalogue] = useState<Catalogue>({ status: "loading" });
  const [catalogueRequest, setCatalogueRequest] = useState(0);
  const [request, setRequest] = useState<PracticeRequest>({ status: "idle" });
  const [setup, setSetup] = useState<{ mode: QuizMode; trigger: HTMLElement } | null>(null);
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

  function navigate(trigger: HTMLElement, destination: () => void) {
    if (protectAttempt) {
      setLeave({ trigger, destination });
      return;
    }
    destination();
  }

  function openSetup(trigger: HTMLElement, mode: QuizMode) {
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

  function renderPage() {
    if (session) {
      return <QuizAttempt
        key={attemptNumber}
        session={session}
        leaving={leave !== null}
        onProtect={setProtectAttempt}
        onRetake={() => setAttemptNumber((number) => number + 1)}
      />;
    }
    if (request.status === "loading") return <CatalogueState kind="loading" title="Loading quiz…" />;
    if (request.status === "error") {
      return <CatalogueState kind="error" title="Could not open the quiz."
        action={<button type="button" className="primary" onClick={() => void startPractice(request.plan)}>Try again</button>} />;
    }
    if (needsReload) {
      return <CatalogueState kind="error" title={request.status === "missing"
        ? "A selected quiz is no longer available."
        : "The catalogue changed while setting up this session."}
        action={<button type="button" className="primary" onClick={reloadCatalogue}>Return to quiz list</button>} />;
    }
    if (catalogue.status === "loading") return <CatalogueState kind="loading" title="Loading quizzes…" />;
    if (catalogue.status === "error") {
      return <CatalogueState kind="error" title="Could not load the quiz catalogue"
        action={<button type="button" className="primary" onClick={reloadCatalogue}>Try again</button>} />;
    }
    if (!quizzes.length) {
      return <CatalogueState kind="empty" title="No quizzes available"
        description="Export a reviewed quiz to add it to the catalogue."
        action={<button type="button" className="primary" onClick={reloadCatalogue}>Reload catalogue</button>} />;
    }
    return <QuizCatalogue quizzes={quizzes} onStart={(quiz, mode) =>
      void startPractice(quickPracticePlan([quiz], mode === "exam" ? `${quiz.title} exam` : quiz.title, mode))} />;
  }

  const pageLayout = session?.mode === "exam" ? " exam-workspace" : session ? " question-layout" : "";

  return (
    <div className={session?.mode === "exam" ? "learner-shell exam-screen" : "learner-shell"}>
      <a className="skip-link" href="#main">Skip to content</a>
      <LearnerHeader
        atHome={!session}
        canStart={canStart}
        onHome={(trigger) => navigate(trigger, reloadCatalogue)}
        onPracticeAll={(trigger) => navigate(trigger, () => void startPractice(quickPracticePlan(quizzes, "All topics")))}
        onSetup={openSetup}
      />
      <main ref={main} id="main" className={`page${pageLayout}`} tabIndex={-1}>
        {renderPage()}
      </main>
      <LearnerFooter />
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
