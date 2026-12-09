"use client";

import { useSyncExternalStore } from "react";
import { ERROR_TEXT, readClientLocale } from "@/i18n/errors";
import type { Locale } from "@/i18n/config";
import { buttonVariants } from "@/components/ui/button";

const noopSubscribe = () => () => {};

/** Locale for client-only screens; the server pass renders Russian, then hydrates. */
export function useClientLocale(): Locale {
  return useSyncExternalStore(noopSubscribe, readClientLocale, () => "ru");
}

/** Shared body of the crash screens (error.tsx and global-error.tsx). */
export function ErrorScreen({
  digest,
  onRetry,
}: {
  digest?: string;
  onRetry: () => void;
}) {
  const t = ERROR_TEXT[useClientLocale()];
  return (
    <div className="bsl-container flex flex-col items-start gap-5 py-24">
      <p className="tabular-nums-mono text-4xl font-bold text-primary">{t.code}</p>
      <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
        {t.title}
      </h1>
      <p className="max-w-[50ch] text-base text-muted-foreground">{t.body}</p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onRetry}
          className={buttonVariants({ variant: "primary" })}
        >
          {t.retry}
        </button>
        {/* Plain <a> on purpose: a full reload is the safest way out of a broken tree. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/"
          className={buttonVariants({ variant: "outline" })}
        >
          {t.home}
        </a>
      </div>
      {digest ? (
        <p className="tabular-nums-mono text-xs text-muted-foreground">ID: {digest}</p>
      ) : null}
    </div>
  );
}
