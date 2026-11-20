"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Accessible contextual tooltip supporting mouse hover, keyboard focus,
 * touch/click toggle, and Escape dismissal without layout shift.
 */
export function Tooltip({
  content,
  label,
  children,
  align = "center",
  side = "top",
  className,
}: {
  content: string;
  label?: string;
  children?: React.ReactNode;
  align?: "left" | "center" | "right";
  side?: "top" | "bottom";
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const alignClass =
    align === "right"
      ? "right-0"
      : align === "left"
        ? "left-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <span
      ref={rootRef}
      className={cn("relative inline-flex items-center", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        aria-label={label ?? content}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!rootRef.current?.contains(e.relatedTarget as Node)) {
            setOpen(false);
          }
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] text-inherit transition-colors duration-[220ms] hover:text-foreground cursor-pointer"
      >
        {children}
        <HelpCircle
          className="size-3.5 shrink-0 text-subtle-foreground transition-colors duration-[220ms] hover:text-foreground"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <span
          id={id}
          role="tooltip"
          className={cn(
            "bsl-enter pointer-events-none absolute z-50 w-64 max-w-[min(17rem,calc(100vw-2rem))] whitespace-normal rounded-[var(--radius-md)] border border-border-strong bg-surface-raised px-3 py-2 text-left text-xs font-normal leading-relaxed text-foreground shadow-[var(--shadow-floating)]",
            side === "bottom" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]",
            alignClass
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}
