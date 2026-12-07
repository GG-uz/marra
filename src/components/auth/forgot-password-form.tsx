"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { localizeApiError } from "@/lib/api-error";
import { isTurnstileError, useTurnstile } from "@/components/auth/turnstile";

export function ForgotPasswordForm({
  t,
  isLocalMailSink = false,
  mailSinkDisplayPath = null,
}: {
  t: Dictionary;
  isLocalMailSink?: boolean;
  mailSinkDisplayPath?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const turnstile = useTurnstile("forgot");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setError(t.auth.validationError);
      return;
    }
    if (!turnstile.ready) {
      setError(t.auth.turnstilePending);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: normalizedEmail,
          turnstileToken: turnstile.token,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        turnstile.reset();
        if (isTurnstileError(data)) {
          setError(t.auth.turnstileFailed);
        } else if (res.status === 429) {
          setError(t.auth.rateLimited);
        } else if (res.status === 400) {
          setError(t.auth.validationError);
        } else if (res.status >= 500) {
          setError(t.auth.serverError);
        } else {
          setError(localizeApiError(data, t, t.common.actionFailed));
        }
        return;
      }
      setSubmitted(true);
    } catch {
      setError(t.auth.networkError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6 sm:p-8"
      noValidate
    >
      {error ? (
        <ToastBanner
          kind="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}

      {submitted ? (
        <div className="flex flex-col gap-4">
          <div
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
          >
            {t.auth.forgotPasswordSent}
          </div>

          {isLocalMailSink && mailSinkDisplayPath ? (
            <div
              role="note"
              className="rounded-[var(--radius-sm)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] px-4 py-3 text-sm text-[var(--color-warning)]"
            >
              <p className="font-semibold">{t.auth.localMailSinkNoticeTitle}</p>
              <p className="mt-1 text-foreground/90">
                {t.auth.localMailSinkNoticeBody}{" "}
                <code className="tabular-nums-mono rounded bg-elevated px-1.5 py-0.5 text-xs text-foreground">
                  {mailSinkDisplayPath}
                </code>
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <Field label={t.auth.email} htmlFor="forgot-email" required>
            <Input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>

          {turnstile.widget}

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full"
          >
            {submitting ? t.common.loading : t.auth.forgotPasswordSubmit}
          </Button>
        </>
      )}

      <p className="border-t border-border pt-4 text-sm text-muted-foreground">
        <Link
          href="/login"
          className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
        >
          {t.auth.backToLogin}
        </Link>
      </p>
    </form>
  );
}
