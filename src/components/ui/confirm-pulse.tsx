"use client";

import { useEffect } from "react";
import { SAVED_EVENT } from "@/lib/ui/confirm";

const ARM_WINDOW_MS = 20_000;
const SHOW_MS = 1600;

/**
 * Remembers which button started the last action (the form's submitter, or a
 * clicked button) and, when `announceSaved()` fires, gives that button the
 * `.is-confirmed` pulse. Destructive buttons never pulse. Renders nothing.
 */
export function ConfirmPulse() {
  useEffect(() => {
    let armed: HTMLElement | null = null;
    let armedAt = 0;

    function arm(el: Element | null | undefined) {
      if (!(el instanceof HTMLButtonElement)) return;
      const variant = el.dataset.variant;
      armed = variant === "destructive" || variant === "danger" ? null : el;
      armedAt = Date.now();
    }

    function onSubmit(e: SubmitEvent) {
      arm(e.submitter);
    }
    function onClick(e: MouseEvent) {
      const target = e.target instanceof Element ? e.target : null;
      arm(target?.closest("button"));
    }
    function onSaved() {
      const el = armed;
      armed = null;
      if (!el || !el.isConnected || Date.now() - armedAt > ARM_WINDOW_MS) {
        return;
      }
      el.classList.remove("is-confirmed");
      void el.offsetWidth; // restart the animation on a repeat save
      el.classList.add("is-confirmed");
      window.setTimeout(() => el.classList.remove("is-confirmed"), SHOW_MS);
    }

    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(SAVED_EVENT, onSaved);
    };
  }, []);

  return null;
}
