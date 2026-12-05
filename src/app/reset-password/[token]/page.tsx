import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { inspectPasswordResetToken } from "@/lib/auth/onboarding";
import {
  checkRateLimitAsync,
  getClientIpFromHeaders,
} from "@/lib/security/rate-limit";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { ThemedMarraLogo } from "@/components/brand/themed-marra-logo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Установка нового пароля" },
    uz: { title: "Yangi parol örnatiş" },
  });
}

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ t }, { token }, reqHeaders] = await Promise.all([
    getServerI18n(),
    params,
    headers(),
  ]);
  const ip = getClientIpFromHeaders(reqHeaders);
  const rl = await checkRateLimitAsync(`reset-inspect:${ip}`, 30, 60_000);
  const state = rl.allowed
    ? await inspectPasswordResetToken(token)
    : ({ status: "invalid" } as const);

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-3">
          <ThemedMarraLogo variant="full" size="md" alt={t.brand.name} />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
              {t.auth.resetPasswordTitle}
            </h1>
            <p className="text-base text-muted-foreground">
              {t.auth.resetPasswordSubtitle}
            </p>
          </div>
        </div>

        {state.status === "valid" ? (
          <ResetPasswordForm token={token} t={t} />
        ) : (
          <div className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6 sm:p-8">
            <div
              role="alert"
              className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
            >
              {state.status === "used"
                ? t.auth.resetTokenUsed
                : state.status === "expired"
                  ? t.auth.resetTokenExpired
                  : t.auth.resetTokenInvalid}
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/forgot-password"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-sm)] bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {t.auth.requestNewReset}
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-elevated px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-surface-hover"
              >
                {t.auth.backToLogin}
              </Link>
            </div>
          </div>
        )}

        <TelegramSupportLink t={t} variant="auth" />
      </div>
    </div>
  );
}
