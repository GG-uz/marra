"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function ForgotPasswordForm({ t }: { t: Dictionary }) {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 429
            ? t.auth.rateLimited
            : data.error || t.auth.invalidCredentials
        );
        return;
      }
      setSubmitted(true);
    } catch {
      setError(t.auth.rateLimited);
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
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      {submitted ? (
        <div
          role="status"
          className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
        >
          {t.auth.forgotPasswordSent}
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

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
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
