"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { localizeApiError } from "@/lib/api-error";

export function ResetPasswordForm({
  token,
  t,
}: {
  token: string;
  t: Dictionary;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(t.auth.newPassword);
      return;
    }
    if (password !== confirmPassword) {
      setError(t.auth.passwordsMismatch);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 429
            ? t.auth.rateLimited
            : res.status === 409
              ? t.auth.resetTokenUsed
              : res.status === 410
                ? t.auth.resetTokenExpired
                : localizeApiError(data, t, t.auth.resetTokenInvalid)
        );
        return;
      }
      setCompleted(true);
    } catch {
      setError(t.auth.resetTokenInvalid);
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

      {completed ? (
        <div className="flex flex-col gap-5">
          <div
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
          >
            {t.auth.resetPasswordSuccess}
          </div>
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            {t.auth.loginSubmit}
          </Link>
        </div>
      ) : (
        <>
          <Field label={t.auth.newPassword} htmlFor="reset-password" required>
            <PasswordInput
              id="reset-password"
              name="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              showPasswordLabel={t.auth.showPassword}
              hidePasswordLabel={t.auth.hidePassword}
            />
          </Field>

          <Field
            label={t.auth.confirmPassword}
            htmlFor="reset-confirm-password"
            required
          >
            <PasswordInput
              id="reset-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={8}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              showPasswordLabel={t.auth.showPassword}
              hidePasswordLabel={t.auth.hidePassword}
            />
          </Field>

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="w-full"
          >
            {submitting ? t.common.loading : t.auth.resetPasswordSubmit}
          </Button>
        </>
      )}
    </form>
  );
}
