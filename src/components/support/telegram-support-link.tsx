"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Send } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import { getSupportTelegramConfig } from "@/lib/config/support";
import { cn } from "@/lib/utils";

export type TelegramSupportVariant = "footer" | "auth" | "compact";

export function TelegramSupportLink({
  t,
  variant = "compact",
  className,
}: {
  t: Dictionary;
  variant?: TelegramSupportVariant;
  className?: string;
}) {
  const support = getSupportTelegramConfig();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(support.handle);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== "undefined") {
      try {
        const el = document.createElement("textarea");
        el.value = support.handle;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        ok = document.execCommand("copy");
        document.body.removeChild(el);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2500);
    }
  }

  if (variant === "footer") {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <a
          href={support.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-[15px] font-medium text-muted-foreground transition-colors duration-[180ms] hover:text-foreground"
        >
          <Send className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{t.support.telegramLabel}</span>
          <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
        </a>
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums-mono text-sm text-foreground">
            {support.handle}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`${t.support.copyUsername} ${support.handle}`}
            title={t.support.copyUsername}
            className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-elevated px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors duration-[180ms] hover:border-border-strong hover:text-foreground"
          >
            {copied ? (
              <>
                <Check className="size-3.5 text-[var(--color-success)]" aria-hidden="true" />
                <span className="text-[var(--color-success)]">{t.support.copied}</span>
              </>
            ) : (
              <>
                <Copy className="size-3.5" aria-hidden="true" />
                <span>{t.support.copyShort}</span>
              </>
            )}
          </button>
        </div>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {copied ? `${t.support.copied}: ${support.handle}` : ""}
        </span>
      </div>
    );
  }

  if (variant === "auth") {
    return (
      <div
        className={cn(
          "flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5",
          className
        )}
      >
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">
            {t.support.contactAdminTitle}
          </p>
          <p className="text-sm text-muted-foreground">
            {t.support.contactAdminSubtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={support.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--radius-md)] border border-border-strong bg-elevated px-4 py-2 text-sm font-semibold text-foreground transition-colors duration-[180ms] hover:border-primary/60 hover:bg-surface-raised"
          >
            <Send className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t.support.contactAdminAction}</span>
            <ExternalLink className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`${t.support.copyUsername} ${support.handle}`}
            title={t.support.copyUsername}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface-raised px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors duration-[180ms] hover:border-border-strong hover:text-foreground"
          >
            <span className="tabular-nums-mono text-foreground">
              {support.handle}
            </span>
            {copied ? (
              <>
                <Check className="size-3.5 text-[var(--color-success)]" aria-hidden="true" />
                <span className="text-xs text-[var(--color-success)]">
                  {t.support.copied}
                </span>
              </>
            ) : (
              <Copy className="size-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {copied ? `${t.support.copied}: ${support.handle}` : ""}
        </span>
      </div>
    );
  }

  // Compact variant for authenticated dashboards (Bank Manager, Organizer, Admin)
  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2 text-sm",
        className
      )}
    >
      <a
        href={support.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors duration-[180ms] hover:text-primary"
      >
        <Send className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{t.support.dashboardHelp}</span>
        <ExternalLink className="size-3 shrink-0 opacity-70" aria-hidden="true" />
      </a>
      <span className="text-border-strong" aria-hidden="true">
        /
      </span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`${t.support.copyUsername} ${support.handle}`}
        title={t.support.copyUsername}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors duration-[180ms] hover:bg-surface-raised hover:text-foreground"
      >
        <span className="tabular-nums-mono text-foreground">
          {support.handle}
        </span>
        {copied ? (
          <>
            <Check className="size-3.5 text-[var(--color-success)]" aria-hidden="true" />
            <span className="text-[var(--color-success)]">{t.support.copied}</span>
          </>
        ) : (
          <Copy className="size-3.5 shrink-0" aria-hidden="true" />
        )}
      </button>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {copied ? `${t.support.copied}: ${support.handle}` : ""}
      </span>
    </div>
  );
}
