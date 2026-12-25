import type { KeyboardEvent } from "react";

export function keepDialogFocus(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:enabled, input:enabled, [tabindex='0']");
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey ? event.target === first : event.target === last) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
