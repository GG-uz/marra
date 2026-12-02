"use client";

import { useState } from "react";
import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";
import type { RoleCode } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import {
  LegalConsentCheckbox,
  getLegalConsentError,
} from "@/components/auth/legal-consent-checkbox";
import { localizeApiError } from "@/lib/api-error";

export function AcceptInviteForm({
  token,
  email,
  fullName,
  roleCode,
  bankName,
  t,
}: {
  token: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  bankName: string | null;
  t: Dictionary;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [acceptedLegal, setAcceptedLegal] = useState(false);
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
    if (!acceptedLegal) {
      setError(getLegalConsentError(t));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ token, password, phone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          res.status === 429
            ? t.auth.rateLimited
            : res.status === 409
              ? t.auth.inviteTokenUsed
              : res.status === 410
                ? t.auth.inviteTokenExpired
                : localizeApiError(data, t, t.auth.inviteTokenInvalid)
        );
        return;
      }

      const role = data.user?.role as RoleCode | undefined;
      const target =
        role === "SUPER_ADMIN"
          ? "/admin"
          : role === "ORGANIZER"
            ? "/organizer"
            : "/dashboard";
      window.location.assign(target);
    } catch {
      setError(t.common.networkError);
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
      <div className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-border bg-elevated/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-foreground">{fullName}</span>
          <Badge variant="info">{t.roles[roleCode]}</Badge>
        </div>
        <p className="tabular-nums-mono text-sm text-muted-foreground">
          {email}
        </p>
        {bankName ? (
          <p className="text-sm text-subtle-foreground">
            {t.auth.inviteBankLabel}:{" "}
            <span className="font-medium text-foreground">{bankName}</span>
          </p>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}

      <Field label={t.auth.newPassword} htmlFor="invite-password" required>
        <PasswordInput
          id="invite-password"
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
        htmlFor="invite-confirm-password"
        required
      >
        <PasswordInput
          id="invite-confirm-password"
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

      <Field label={t.auth.invitePhoneOptional} htmlFor="invite-phone">
        <Input
          id="invite-phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder="+998 90 000 00 00"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>

      <LegalConsentCheckbox
        id="invite-legal-consent"
        checked={acceptedLegal}
        onChange={setAcceptedLegal}
        t={t}
      />

      <Button type="submit" size="lg" disabled={submitting} className="w-full">
        {submitting ? t.common.loading : t.auth.inviteSubmit}
      </Button>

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