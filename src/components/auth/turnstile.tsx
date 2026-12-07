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
 * Cloudflare Turnstile for a form. The widget stays invisible unless
 * Cloudflare wants an interaction; `token` is what the API route verifies.
 * Without a site key it is disabled and `token` is never required.
 */
export function useTurnstile(action: "login" | "register" | "forgot") {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const enabled = SITE_KEY !== "";

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: SITE_KEY,
          action,
          theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
          // Turnstile has no Uzbek; "auto" follows the browser language.
          language: document.documentElement.lang === "ru" ? "ru" : "auto",
          size: "flexible",
          appearance: "interaction-only",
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
  }, [enabled, action]);

  // A token is single-use: get a fresh one after every submit attempt.
  const reset = useCallback(() => {
    setToken(null);
    if (widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
    }
  }, []);

  const widget = enabled ? (
    <div ref={containerRef} className="marra-turnstile empty:hidden" />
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
