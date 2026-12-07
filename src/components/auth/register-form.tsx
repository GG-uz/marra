"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Building2, GraduationCap } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { CorporateKind, OrganizationType } from "@/types/domain";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CitySelect } from "@/components/ui/city-select";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { ToastBanner } from "@/components/ui/toast";
import {
  LegalConsentCheckbox,
  getLegalConsentError,
} from "@/components/auth/legal-consent-checkbox";
import { localizeApiError } from "@/lib/api-error";
import { isTurnstileError, useTurnstile } from "@/components/auth/turnstile";

const ORG_TYPE_OPTIONS: {
  value: OrganizationType;
  badgeVariant: "success" | "info" | "warning";
}[] = [
  { value: "UNIVERSITY", badgeVariant: "success" },
  { value: "CORPORATE", badgeVariant: "success" },
  { value: "SCHOOL", badgeVariant: "success" },
];

export function RegisterForm({
  initialOrganizationType = "UNIVERSITY",
  locale,
  t,
}: {
  initialOrganizationType?: OrganizationType;
  locale: Locale;
  t: Dictionary;
}) {
  const [form, setForm] = useState({
    organizationType: initialOrganizationType as OrganizationType,
    corporateKind: "COMPANY" as CorporateKind,
    bankName: "",
    shortName: "",
    licenseNumber: "",
    city: "Tashkent",
    websiteUrl: "",
    description: "",
    firstName: "",
    lastName: "",
    applicantTitle: "",
    applicantEmail: "",
    applicantPhone: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const turnstile = useTurnstile("register");
  // One block of questions at a time: who you are, the organization, then you.
  const [step, setStep] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const LAST_STEP = 2;

  function goTo(next: number) {
    setStep(next);
    setError(null);
    // Bring the start of the form (progress + first field) into view.
    requestAnimationFrame(() => {
      const el = formRef.current;
      if (!el) return;
      if (el.getBoundingClientRect().top < 0)
        el.scrollIntoView({ block: "start" });
      el.querySelector<HTMLElement>("[data-step-start]")?.focus({
        preventScroll: true,
      });
    });
  }

  function updateField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    // Earlier steps: the browser has already checked this step's fields.
    if (step < LAST_STEP) {
      goTo(step + 1);
      return;
    }
    if (!acceptedLegal) {
      setError(getLegalConsentError(t));
      return;
    }
    if (!turnstile.ready) {
      setError(t.auth.turnstilePending);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/bank-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          // The server keeps one full-name field: "First Last".
          applicantName:
            `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
          acceptedLegal: acceptedLegal,
          turnstileToken: turnstile.token,
          corporateKind:
            form.organizationType === "CORPORATE" ? form.corporateKind : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        turnstile.reset();
        if (isTurnstileError(data)) {
          setError(t.auth.turnstileFailed);
        } else if (res.status === 429) {
          setError(t.auth.rateLimited);
        } else if (
          res.status === 409 &&
          typeof data.error === "string" &&
          data.error.toLowerCase().includes("pending")
        ) {
          setError(t.auth.duplicatePendingApp);
        } else {
          setError(localizeApiError(data, t, t.common.actionFailed));
        }
        return;
      }
      setSubmittedId(data.id);
    } catch {
      setError(t.common.networkError);
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedId) {
    return (
      <div className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] p-6 sm:p-8">
        <p className="text-base font-medium text-foreground">
          {t.auth.registerSuccess}
        </p>
        <p className="tabular-nums-mono text-sm text-muted-foreground">
          ID: {submittedId}
        </p>
        <div>
          <Link
            href="/login"
            className={buttonVariants({ variant: "secondary" })}
          >
            {t.nav.login}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="flex scroll-mt-24 flex-col gap-8 rounded-[var(--radius-md)] border border-border bg-surface p-6 sm:p-8"
    >
      {/* Progress: three steps */}
      <div className="flex flex-col gap-3">
        <p
          data-step-start
          tabIndex={-1}
          aria-live="polite"
          className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground outline-none"
        >
          <span className="tabular-nums-mono">
            {t.auth.registerWizard.progress.replace("{n}", String(step + 1))}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-display text-xl font-bold text-foreground">
            {t.auth.registerWizard.titles[step]}
          </span>
        </p>
        <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-colors duration-[230ms]",
                i <= step ? "bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>
      </div>

      {error ? (
        <ToastBanner
          kind="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}

      {step === 0 ? (
        <fieldset className="flex flex-col gap-4 border-0 p-0">
          <legend className="sr-only">{t.auth.registerWizard.titles[0]}</legend>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <span className="text-sm font-medium text-foreground">
                {t.auth.organizationTypeLabel}
                <span className="ml-1 text-primary" aria-hidden="true">
                  *
                </span>
              </span>
              <span className="text-xs text-subtle-foreground">
                {t.auth.organizationTypeHint}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label={t.auth.organizationTypeLabel}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            >
              {ORG_TYPE_OPTIONS.map((opt) => {
                const selected = form.organizationType === opt.value;
                const div = t.marra.divisions.byType[opt.value];
                const Icon =
                  opt.value === "UNIVERSITY"
                    ? GraduationCap
                    : opt.value === "CORPORATE"
                      ? Building2
                      : BookOpen;
                return (
                  <label
                    key={opt.value}
                    className={cn(
                      "flex flex-col gap-2 rounded-[var(--radius-md)] border p-3.5 transition-colors duration-[200ms]",
                      "cursor-pointer",
                      selected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground",
                      !selected
                        ? "hover:border-border-strong hover:text-foreground"
                        : null,
                    )}
                  >
                    <input
                      type="radio"
                      name="organizationType"
                      value={opt.value}
                      required
                      checked={selected}
                      onChange={() => {
                        setForm((prev) => ({
                          ...prev,
                          organizationType: opt.value,
                        }));
                      }}
                      className="sr-only"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex size-8 items-center justify-center rounded-[var(--radius-sm)] border",
                          selected
                            ? "border-primary/50 bg-primary/15 text-primary"
                            : "border-border bg-surface text-foreground",
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <Badge variant={opt.badgeVariant}>{div.status}</Badge>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-display text-sm font-bold text-foreground">
                        {t.marra.orgTypes[opt.value]}
                      </span>
                      <span className="line-clamp-2 text-[11px] leading-snug text-subtle-foreground">
                        {div.tagline}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {form.organizationType === "CORPORATE" ? (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-foreground">
                {t.auth.corporateKindLabel}
              </span>
              <div
                role="radiogroup"
                aria-label={t.auth.corporateKindLabel}
                className="grid grid-cols-2 gap-2.5"
              >
                {(["BANK", "COMPANY"] as const).map((kind) => {
                  const selected = form.corporateKind === kind;
                  return (
                    <label
                      key={kind}
                      className={cn(
                        "flex cursor-pointer items-center justify-center rounded-[var(--radius-md)] border px-3 py-2.5 text-sm font-semibold transition-colors duration-[200ms]",
                        selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:border-border-strong hover:text-foreground",
                      )}
                    >
                      <input
                        type="radio"
                        name="corporateKind"
                        value={kind}
                        checked={selected}
                        onChange={() =>
                          setForm((prev) => ({ ...prev, corporateKind: kind }))
                        }
                        className="sr-only"
                      />
                      {t.marra.corporateKinds[kind]}
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          <Field label={t.auth.city} htmlFor="reg-city" required>
            <CitySelect
              id="reg-city"
              value={form.city}
              onChange={(value) => updateField("city", value)}
              locale={locale}
              t={t}
              required
            />
          </Field>
        </fieldset>
      ) : null}

      {step === 1 ? (
        <fieldset className="flex flex-col gap-4 border-0 p-0">
          <legend className="sr-only">{t.auth.bankSection}</legend>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t.auth.bankName} htmlFor="reg-bank-name" required>
              <Input
                id="reg-bank-name"
                required
                placeholder={t.auth.examples.orgName[form.organizationType]}
                value={form.bankName}
                onChange={(e) => updateField("bankName", e.target.value)}
              />
            </Field>
            <Field label={t.auth.shortName} htmlFor="reg-short-name" required>
              <Input
                id="reg-short-name"
                required
                placeholder={t.auth.examples.shortName[form.organizationType]}
                value={form.shortName}
                onChange={(e) => updateField("shortName", e.target.value)}
              />
            </Field>
            <Field
              label={t.auth.licenseNumber}
              htmlFor="reg-license"
              className="sm:col-span-2"
            >
              <Input
                id="reg-license"
                placeholder={t.auth.examples.licenseNumber}
                value={form.licenseNumber}
                onChange={(e) => updateField("licenseNumber", e.target.value)}
              />
            </Field>
          </div>

          <Field label={t.auth.websiteUrl} htmlFor="reg-website">
            <Input
              id="reg-website"
              type="url"
              placeholder={t.auth.examples.website}
              value={form.websiteUrl}
              onChange={(e) => updateField("websiteUrl", e.target.value)}
            />
          </Field>

          <Field label={t.auth.description} htmlFor="reg-description">
            <Textarea
              id="reg-description"
              placeholder={t.auth.examples.description}
              value={form.description}
              onChange={(e) => updateField("description", e.target.value)}
            />
          </Field>
        </fieldset>
      ) : null}

      {step === 2 ? (
        <>
          <fieldset className="flex flex-col gap-4 border-0 p-0">
            <legend className="sr-only">{t.auth.repSection}</legend>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={t.auth.firstName}
                htmlFor="reg-rep-first-name"
                required
              >
                <Input
                  id="reg-rep-first-name"
                  required
                  autoComplete="given-name"
                  maxLength={60}
                  placeholder={t.auth.examples.firstName}
                  value={form.firstName}
                  onChange={(e) => updateField("firstName", e.target.value)}
                />
              </Field>
              <Field
                label={t.auth.lastName}
                htmlFor="reg-rep-last-name"
                required
              >
                <Input
                  id="reg-rep-last-name"
                  required
                  autoComplete="family-name"
                  maxLength={60}
                  placeholder={t.auth.examples.lastName}
                  value={form.lastName}
                  onChange={(e) => updateField("lastName", e.target.value)}
                />
              </Field>
              <Field
                label={t.auth.applicantTitle}
                htmlFor="reg-rep-title"
                required
                className="sm:col-span-2"
              >
                <Input
                  id="reg-rep-title"
                  required
                  autoComplete="organization-title"
                  placeholder={t.auth.examples.title}
                  value={form.applicantTitle}
                  onChange={(e) =>
                    updateField("applicantTitle", e.target.value)
                  }
                />
              </Field>
              <Field label={t.auth.email} htmlFor="reg-rep-email" required>
                <Input
                  id="reg-rep-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={t.auth.examples.email}
                  value={form.applicantEmail}
                  onChange={(e) =>
                    updateField("applicantEmail", e.target.value)
                  }
                />
              </Field>
              <Field
                label={t.auth.applicantPhone}
                htmlFor="reg-rep-phone"
                required
              >
                <Input
                  id="reg-rep-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  placeholder={t.auth.examples.phone}
                  value={form.applicantPhone}
                  onChange={(e) =>
                    updateField("applicantPhone", e.target.value)
                  }
                />
              </Field>
            </div>

            <Field
              label={t.auth.password}
              htmlFor="reg-password"
              required
              hint={t.auth.passwordHint}
            >
              <PasswordInput
                id="reg-password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={form.password}
                onChange={(e) => updateField("password", e.target.value)}
                showPasswordLabel={t.auth.showPassword}
                hidePasswordLabel={t.auth.hidePassword}
              />
            </Field>
          </fieldset>

          <LegalConsentCheckbox
            id="reg-legal-consent"
            checked={acceptedLegal}
            onChange={setAcceptedLegal}
            t={t}
          />

          {turnstile.widget}
        </>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {step > 0 ? (
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={() => goTo(step - 1)}
            disabled={submitting}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t.auth.registerWizard.back}
          </Button>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Button
          type="submit"
          size="lg"
          loading={submitting}
          className="sm:min-w-56"
        >
          {step < LAST_STEP
            ? t.auth.registerWizard.next
            : submitting
              ? t.common.loading
              : t.auth.registerSubmit}
        </Button>
      </div>
    </form>
  );
}
