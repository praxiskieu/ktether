import { useEffect, useId, useRef } from "react";

interface ConfirmationDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmationDialog({ title, message, confirmLabel, onCancel, onConfirm }: ConfirmationDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    dialog.current?.showModal();
    cancel.current?.focus();
  }, []);

  function cancelDialog() {
    if (!dialog.current?.open) return;
    dialog.current.close();
    onCancel();
  }

  return (
    <dialog
      ref={dialog}
      className="submission-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.shiftKey && event.target === cancel.current) {
          event.preventDefault();
          confirm.current?.focus();
        } else if (!event.shiftKey && event.target === confirm.current) {
          event.preventDefault();
          cancel.current?.focus();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        cancelDialog();
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-message`}>{message}</p>
      <div className="submission-actions">
        <button ref={cancel} className="secondary" onClick={cancelDialog}>Keep answering</button>
        <button
          ref={confirm}
          className="primary"
          onClick={() => {
            if (!dialog.current?.open) return;
            dialog.current.close();
            onConfirm();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
