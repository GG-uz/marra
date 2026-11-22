"use client";

import { useEffect, useRef, type RefObject } from "react";

export type ScrollRevealVariant =
  | "heading"
  | "copy"
  | "block"
  | "card"
  | "panel";

export interface UseScrollRevealOptions {
  /** Base visibility ratio trigger (default 0.12 = 12% visible, within 10–15%). */
  threshold?: number;
  /** Maximum reveal duration + delay in ms, used for post-transition cleanup fallback. */
  cleanupTimeoutMs?: number;
  /** Disable animation explicitly when needed. */
  disabled?: boolean;
}

const DEFAULT_THRESHOLD = 0.12;
const INITIAL_VIEWPORT_CUTOFF_RATIO = 0.92;

/**
 * Progressive-enhancement scroll reveal hook using native IntersectionObserver.
 *
 * Guarantees:
 * - SSR & no-JS safe: elements render fully visible (`opacity: 1`) until hydrated on client.
 * - No distracting entrance on above-the-fold content already in the initial viewport.
 * - Elements already scrolled past (e.g. deep anchor navigation `#how-it-works`) stay visible.
 * - Triggers once per page visit when ~12% visible (with safe threshold capping for tall blocks).
 * - Respects `prefers-reduced-motion: reduce` and unsupported browsers.
 * - Promotes state to `visible` after transition to release compositor layers and avoid transform traps.
 */
export function useScrollReveal<T extends HTMLElement = HTMLDivElement>(
  options: UseScrollRevealOptions = {}
): RefObject<T | null> {
  const {
    threshold = DEFAULT_THRESHOLD,
    cleanupTimeoutMs = 2200,
    disabled = false,
  } = options;
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (disabled) {
      el.dataset.revealState = "visible";
      return;
    }

    // Never hide content when reduced motion is preferred or IntersectionObserver is unavailable
    if (
      typeof window === "undefined" ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      el.dataset.revealState = "visible";
      return;
    }

    // Already shown earlier in this mount lifecycle
    if (
      el.dataset.revealState === "revealed" ||
      el.dataset.revealState === "visible"
    ) {
      return;
    }

    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || 800;
    const rect = el.getBoundingClientRect();

    // Keep initially visible above-the-fold elements AND elements above a deep-linked scroll position visible
    const isAlreadyInOrAboveViewport =
      rect.bottom <= 0 ||
      rect.top < viewportHeight * INITIAL_VIEWPORT_CUTOFF_RATIO;

    if (isAlreadyInOrAboveViewport) {
      el.dataset.revealState = "visible";
      return;
    }

    // Element is off-screen below the fold: prime silently without visual flicker or layout shift
    el.dataset.revealState = "hidden";

    let cleanupTimer: number | undefined;
    let rafId: number | undefined;
    let rafId2: number | undefined;
    let finished = false;

    const finalize = () => {
      if (finished) return;
      finished = true;
      if (cleanupTimer !== undefined) {
        window.clearTimeout(cleanupTimer);
        cleanupTimer = undefined;
      }
      el.dataset.revealState = "visible";
    };

    const handleTransitionEnd = (event: TransitionEvent) => {
      if (event.target === el && event.propertyName === "opacity") {
        el.removeEventListener("transitionend", handleTransitionEnd);
        finalize();
      }
    };

    const triggerReveal = () => {
      if (el.dataset.revealState !== "hidden") return;
      el.addEventListener("transitionend", handleTransitionEnd);
      // Double-rAF guarantees the hidden style is committed to paint before transitioning
      rafId = window.requestAnimationFrame(() => {
        rafId2 = window.requestAnimationFrame(() => {
          if (el.dataset.revealState === "hidden") {
            el.dataset.revealState = "revealed";
          }
        });
      });
      cleanupTimer = window.setTimeout(() => {
        el.removeEventListener("transitionend", handleTransitionEnd);
        finalize();
      }, cleanupTimeoutMs);
    };

    // Guard tall panels/tables on mobile screens so they never fail to reach the threshold ratio
    const effectiveThreshold =
      rect.height > viewportHeight * 0.85
        ? Math.max(0.02, Math.min(threshold, (viewportHeight * threshold) / rect.height))
        : threshold;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const enteredFromBelow =
            entry.isIntersecting && entry.intersectionRatio >= effectiveThreshold;
          const scrolledPast =
            entry.boundingClientRect.top <
            viewportHeight * INITIAL_VIEWPORT_CUTOFF_RATIO;

          if (enteredFromBelow || scrolledPast) {
            observer.unobserve(el);
            triggerReveal();
            break;
          }
        }
      },
      {
        threshold: [effectiveThreshold, Math.min(1, threshold)],
        rootMargin: "0px 0px -3% 0px",
      }
    );

    observer.observe(el);

    return () => {
      observer.disconnect();
      el.removeEventListener("transitionend", handleTransitionEnd);
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      if (rafId2 !== undefined) window.cancelAnimationFrame(rafId2);
      if (cleanupTimer !== undefined) window.clearTimeout(cleanupTimer);
    };
  }, [threshold, cleanupTimeoutMs, disabled]);

  return ref;
}
