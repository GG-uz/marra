"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  useScrollReveal,
  type ScrollRevealVariant,
} from "@/hooks/use-scroll-reveal";

type RevealTag = "div" | "section" | "article" | "aside" | "header" | "li";

export interface ScrollRevealProps {
  children: ReactNode;
  /** Semantic motion preset matching MARRA's slow, smooth scroll-reveal timings. */
  variant?: ScrollRevealVariant;
  /** HTML element tag to render (use `"li"` inside lists to preserve semantic HTML). */
  as?: RevealTag;
  /** Optional 0-based index for staggered card/item reveals. */
  staggerIndex?: number;
  /** Delay between staggered cards in ms (default 150ms, within 120–180ms). */
  staggerStepMs?: number;
  /** Cap stagger index so large lists never leave lower cards hidden too long. */
  maxStaggerIndex?: number;
  /** Additional explicit delay in ms (e.g., supporting copy entering after a heading). */
  delayMs?: number;
  /** Optional IntersectionObserver visibility ratio trigger (default 0.12). */
  threshold?: number;
  /** Optional DOM id (useful for anchor targets such as `#how-it-works`). */
  id?: string;
  /** Optional accessible heading label reference. */
  "aria-labelledby"?: string;
  /** Optional test identifier. */
  "data-testid"?: string;
  className?: string;
  style?: CSSProperties;
}

const DEFAULT_DELAY_BY_VARIANT: Record<ScrollRevealVariant, number> = {
  heading: 0,
  copy: 140,
  block: 0,
  card: 0,
  panel: 0,
};

const MAX_DURATION_BY_VARIANT: Record<ScrollRevealVariant, number> = {
  heading: 1200,
  copy: 1250,
  block: 1300,
  card: 1350,
  panel: 1420,
};

export function ScrollReveal({
  children,
  variant = "block",
  as = "div",
  staggerIndex = 0,
  staggerStepMs = 150,
  maxStaggerIndex = 3,
  delayMs,
  threshold = 0.12,
  id,
  "aria-labelledby": ariaLabelledBy,
  "data-testid": dataTestId,
  className,
  style,
}: ScrollRevealProps) {
  const baseDelay = delayMs ?? DEFAULT_DELAY_BY_VARIANT[variant];
  const boundedIndex = Math.max(0, Math.min(staggerIndex, maxStaggerIndex));
  const totalDelayMs = baseDelay + boundedIndex * staggerStepMs;
  const cleanupTimeoutMs = MAX_DURATION_BY_VARIANT[variant] + totalDelayMs + 250;

  const ref = useScrollReveal<HTMLElement>({
    threshold,
    cleanupTimeoutMs,
  });

  const mergedStyle: CSSProperties =
    totalDelayMs > 0
      ? ({
          ...style,
          "--reveal-delay": `${totalDelayMs}ms`,
        } as CSSProperties)
      : { ...style };

  const sharedProps = {
    id,
    "aria-labelledby": ariaLabelledBy,
    "data-testid": dataTestId,
    "data-reveal": variant,
    className,
    style: Object.keys(mergedStyle).length > 0 ? mergedStyle : undefined,
  };

  switch (as) {
    case "section":
      return (
        <section ref={ref as React.RefObject<HTMLElement | null>} {...sharedProps}>
          {children}
        </section>
      );
    case "article":
      return (
        <article ref={ref as React.RefObject<HTMLElement | null>} {...sharedProps}>
          {children}
        </article>
      );
    case "aside":
      return (
        <aside ref={ref as React.RefObject<HTMLElement | null>} {...sharedProps}>
          {children}
        </aside>
      );
    case "header":
      return (
        <header ref={ref as React.RefObject<HTMLElement | null>} {...sharedProps}>
          {children}
        </header>
      );
    case "li":
      return (
        <li ref={ref as React.RefObject<HTMLLIElement | null>} {...sharedProps}>
          {children}
        </li>
      );
    default:
      return (
        <div ref={ref as React.RefObject<HTMLDivElement | null>} {...sharedProps}>
          {children}
        </div>
      );
  }
}
