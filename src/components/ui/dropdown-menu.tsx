"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownMenuItem {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: React.ReactNode;
  variant?: "default" | "danger";
}

/**
 * Keyboard-accessible animated dropdown menu (ArrowUp/ArrowDown/Home/End/Escape,
 * outside click dismissal, zero layout shift, respects prefers-reduced-motion).
 */
export function DropdownMenu({
  triggerLabel,
  triggerSubLabel,
  triggerIcon,
  headerTitle,
  headerSubtitle,
  items,
  align = "right",
  avatar,
  className,
}: {
  triggerLabel: string;
  /** Compact round trigger showing these initials; `triggerLabel` becomes its accessible name. */
  avatar?: string;
  triggerSubLabel?: string;
  triggerIcon?: React.ReactNode;
  headerTitle?: string;
  headerSubtitle?: string;
  items: DropdownMenuItem[];
  align?: "left" | "right";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      const focusables = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
      );
      if (focusables.length === 0) return;

      const idx = focusables.indexOf(document.activeElement as HTMLElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        focusables[(idx + 1) % focusables.length]?.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        focusables[(idx - 1 + focusables.length) % focusables.length]?.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        focusables[0]?.focus();
      } else if (e.key === "End") {
        e.preventDefault();
        focusables[focusables.length - 1]?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" && !open) {
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => {
        menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      });
    }
  }

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      {avatar ? (
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          aria-label={triggerLabel}
          title={triggerLabel}
          onClick={() => setOpen((prev) => !prev)}
          onKeyDown={handleTriggerKeyDown}
          className={cn(
            "inline-flex size-10 cursor-pointer items-center justify-center rounded-full border border-primary/45 bg-primary/10 text-sm font-bold uppercase text-foreground transition-[background-color,border-color,box-shadow] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-primary hover:bg-primary/20",
            open ? "border-primary bg-primary/20 shadow-[0_0_0_3px_color-mix(in_oklch,var(--color-accent)_22%,transparent)]" : ""
          )}
        >
          <span aria-hidden="true">{avatar}</span>
        </button>
      ) : (
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-md)] border border-border bg-surface px-2.5 py-1.5 text-sm font-medium text-foreground transition-[background-color,border-color,color] duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-border-strong hover:bg-surface-raised cursor-pointer",
          open ? "border-border-strong bg-surface-raised" : ""
        )}
      >
        {triggerIcon}
        <span className="max-w-[88px] truncate xl:max-w-[116px] 2xl:max-w-[160px]">
          {triggerLabel}
        </span>
        {triggerSubLabel ? (
          <span className="hidden text-xs text-subtle-foreground xl:inline">
            {triggerSubLabel}
          </span>
        ) : null}
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-subtle-foreground transition-transform duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
            open ? "rotate-180 text-foreground" : ""
          )}
          aria-hidden="true"
        />
      </button>
      )}

      {open ? (
        <div
          id={menuId}
          ref={menuRef}
          role="menu"
          className={cn(
            "bsl-enter absolute top-[calc(100%+8px)] z-50 min-w-[230px] rounded-[var(--radius-md)] border border-border-strong bg-surface p-1.5 shadow-[var(--shadow-floating)]",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          {headerTitle ? (
            <div className="mb-1 border-b border-border px-2.5 py-2">
              <p className="truncate text-sm font-semibold text-foreground">
                {headerTitle}
              </p>
              {headerSubtitle ? (
                <p className="truncate text-xs text-subtle-foreground">
                  {headerSubtitle}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-0.5">
            {items.map((item) => {
              const itemClasses = cn(
                "flex min-h-10 w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-sm font-medium transition-colors duration-[220ms] cursor-pointer",
                item.variant === "danger"
                  ? "text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
                  : "text-muted-foreground hover:bg-surface-raised hover:text-foreground"
              );

              if (item.href) {
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={itemClasses}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                );
              }

              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={itemClasses}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
