import { useEffect, useRef } from "react";
import type { QuizMode } from "./practice-plan.js";

interface LearnerHeaderProps {
  atHome: boolean;
  canStart: boolean;
  onHome: (trigger: HTMLElement) => void;
  onPracticeAll: (trigger: HTMLElement) => void;
  onSetup: (trigger: HTMLElement, mode: QuizMode) => void;
}

export function LearnerHeader({ atHome, canStart, onHome, onPracticeAll, onSetup }: LearnerHeaderProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  const toggle = useRef<HTMLElement>(null);

  useEffect(() => {
    function closeOutside(event: MouseEvent) {
      const details = menu.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    }
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, []);

  function selectPractice(action: (trigger: HTMLElement) => void) {
    const trigger = toggle.current;
    const details = menu.current;
    if (!trigger || !details) return;
    trigger.focus({ preventScroll: true });
    details.open = false;
    action(trigger);
  }

  return (
    <header className="site-header">
      <div className="site-header-inner learner-header-inner">
        <button type="button" className="brand-home" aria-label="Ktether home" onClick={(event) => onHome(event.currentTarget)}>
          <span className="brand-mark" aria-hidden="true" />Ktether
        </button>
        <nav className="primary-nav" aria-label="Main navigation">
          <button type="button" aria-current={atHome ? "page" : undefined} onClick={(event) => onHome(event.currentTarget)}>
            Home
          </button>
          <details className="practice-menu" ref={menu} onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.preventDefault();
            event.currentTarget.open = false;
            toggle.current?.focus({ preventScroll: true });
          }}>
            <summary
              ref={toggle}
              aria-disabled={!canStart || undefined}
              onClick={(event) => { if (!canStart) event.preventDefault(); }}
            >Practice</summary>
            <div className="practice-menu-actions">
              <button type="button" aria-label="Practice all topics" disabled={!canStart}
                onClick={() => selectPractice(onPracticeAll)}>All topics</button>
              <button type="button" aria-haspopup="dialog" disabled={!canStart}
                onClick={() => selectPractice((trigger) => onSetup(trigger, "practice"))}>Custom practice</button>
            </div>
          </details>
          <button type="button" className="nav-exam" aria-haspopup="dialog" disabled={!canStart}
            onClick={(event) => onSetup(event.currentTarget, "exam")}>Start exam</button>
        </nav>
      </div>
    </header>
  );
}

export function LearnerFooter() {
  return (
    <footer className="learner-footer">
      <div className="learner-footer-inner">
        <div className="learner-footer-brand">
          <span className="learner-brand"><span className="brand-mark" aria-hidden="true" />Ktether</span>
          <span className="learner-footer-tagline">Learning grounded in your sources.</span>
        </div>
      </div>
    </footer>
  );
}
