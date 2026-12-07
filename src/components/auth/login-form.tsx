"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { ToastBanner } from "@/components/ui/toast";
import { isTurnstileError, useTurnstile } from "@/components/auth/turnstile";

export function LoginForm({ t }: { t: Dictionary }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const turnstile = useTurnstile("login");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const normalizedEmail = email.trim();
    if (!normalizedEmail || !normalizedEmail.includes("@") || password.length < 8) {
      setError(t.auth.validationError);
      return;
    }
    if (!turnstile.ready) {
      setError(t.auth.turnstilePending);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          turnstileToken: turnstile.token,
        }),
      });

      let data: { user?: { role?: string }; error?: string } | null = null;
      try {
        data = (await res.json()) as { user?: { role?: string }; error?: string };
      } catch {
        data = null;
      }

      if (!res.ok) {
        turnstile.reset();
        if (isTurnstileError(data)) {
          setError(t.auth.turnstileFailed);
        } else if (res.status === 429) {
          setError(t.auth.rateLimited);
        } else if (res.status === 400) {
          setError(t.auth.validationError);
        } else if (res.status === 401) {
          setError(t.auth.invalidCredentials);
        } else if (res.status === 403) {
          setError(t.auth.accountUnavailable);
        } else if (res.status >= 500) {
          setError(t.auth.serverError);
        } else {
          setError(t.auth.invalidCredentials);
        }
        return;
      }

      // Confirm that the browser accepted and persisted the HttpOnly session cookie
      const sessionCheck = await fetch("/api/auth/me", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const sessionPayload = sessionCheck.ok
        ? ((await sessionCheck.json()) as { user?: { role?: string } | null })
        : null;
      if (!sessionPayload?.user) {
        setError(t.auth.sessionCookieBlocked);
        return;
      }

      const role = sessionPayload.user.role ?? data?.user?.role;
      const target =
        role === "SUPER_ADMIN"
          ? "/admin"
          : role === "ORGANIZER"
            ? "/organizer"
            : "/dashboard";

      // Full navigation ensures fresh server render with committed session cookie and zero stale RSC redirect cache
      window.location.assign(target);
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

      <Field label={t.auth.email} htmlFor="login-email" required>
        <Input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>

      <Field label={t.auth.password} htmlFor="login-password" required>
        <PasswordInput
          id="login-password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          showPasswordLabel={t.auth.showPassword}
          hidePasswordLabel={t.auth.hidePassword}
        />
      </Field>

      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t.auth.forgotPasswordLink}
        </Link>
      </div>

      {turnstile.widget}

      <Button
        type="submit"
        size="lg"
        loading={submitting}
        className="w-full"
      >
        {submitting ? t.common.loading : t.auth.loginSubmit}
      </Button>

      <p className="border-t border-border pt-4 text-sm text-muted-foreground">
        {t.auth.noAccount}{" "}
        <Link
          href="/register"
          className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
        >
          {t.auth.registerLink}
        </Link>
      </p>
    </form>
  );
}
