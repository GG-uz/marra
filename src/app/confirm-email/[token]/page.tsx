import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { confirmApplicationEmail } from "@/lib/auth/application-email";
import {
  checkRateLimitAsync,
  getClientIpFromHeaders,
} from "@/lib/security/rate-limit";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { ThemedMarraLogo } from "@/components/brand/themed-marra-logo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Подтверждение почты" },
    uz: { title: "Elektron poçtani tasdiqlaş" },
  });
}

/**
 * Opened from the email sent after an organization application. Confirming is
 * idempotent and only proves the applicant reads this inbox; it grants nothing.
 */
export default async function ConfirmEmailPage({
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
  const rl = await checkRateLimitAsync(`app-email-confirm:${ip}`, 30, 60_000);
  const result = rl.allowed ? await confirmApplicationEmail(token) : "invalid";
  const ok = result === "confirmed" || result === "already";
  const message =
    result === "confirmed"
      ? t.auth.confirmEmailDone
      : result === "already"
        ? t.auth.confirmEmailAlready
        : result === "expired"
          ? t.auth.confirmEmailExpired
          : t.auth.confirmEmailInvalid;

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-3">
          <ThemedMarraLogo variant="full" size="md" alt={t.brand.name} />
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
            {t.auth.confirmEmailTitle}
          </h1>
        </div>

        <div className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6 sm:p-8">
          <div
            role={ok ? "status" : "alert"}
            className={
              ok
                ? "rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
                : "rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
            }
          >
            {message}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-sm)] bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              {t.auth.toHome}
            </Link>
          </div>
        </div>

        <TelegramSupportLink t={t} variant="auth" />
      </div>
    </div>
  );
}
