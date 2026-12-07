"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Public widget key; empty until the owner creates the Turnstile widget. */
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () =>
        window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"));
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error("turnstile"));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/**
 * Cloudflare Turnstile for a form: a visible "verifying…" box above the
 * submit button that follows the site theme; `token` is what the API route
 * verifies.
 * Without a site key it is disabled and `token` is never required.
 */
export function useTurnstile(action: "login" | "register" | "forgot") {
  // State, not a ref: a form can mount the box later (on its last step), and
  // the widget must render whenever the box appears.
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const enabled = SITE_KEY !== "";
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  // Follow the site's theme toggle (data-theme on <html>).
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const read = () => setTheme(root.dataset.theme === "light" ? "light" : "dark");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container) return;
        widgetIdRef.current = api.render(container, {
          sitekey: SITE_KEY,
          action,
          theme,
          // Turnstile has no Uzbek; "auto" follows the browser language.
          language: document.documentElement.lang === "ru" ? "ru" : "auto",
          size: "normal",
          appearance: "always",
          callback: (value: string) => setToken(value),
          "expired-callback": () => setToken(null),
          "error-callback": () => setToken(null),
        });
      })
      .catch(() => setToken(null));
    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
      }
      widgetIdRef.current = null;
    };
  }, [enabled, action, theme, container]);

  // A token is single-use: get a fresh one after every submit attempt.
  const reset = useCallback(() => {
    setToken(null);
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, []);

  // Space for the 65px box is held up front so the form does not jump.
  const widget = enabled ? (
    <div className="flex min-h-[65px] justify-center">
      <div ref={setContainer} className="marra-turnstile" />
    </div>
  ) : null;

  return { enabled, token, reset, widget, ready: !enabled || token !== null };
}

/** True when the API rejected the request because of the anti-bot check. */
export function isTurnstileError(data: unknown): boolean {
  return (
    !!data &&
    typeof data === "object" &&
    typeof (data as { error?: unknown }).error === "string" &&
    (data as { error: string }).error.startsWith("Anti-bot check")
  );
}
