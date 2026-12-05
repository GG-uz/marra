import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import path from "node:path";
import { getServerI18n } from "@/i18n/server";
import { getMailSinkDir, isSmtpTransportEnabled } from "@/lib/mail/mailer";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { ThemedMarraLogo } from "@/components/brand/themed-marra-logo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Восстановление доступа" },
    uz: { title: "Kirişni tiklaş" },
  });
}

export default async function ForgotPasswordPage() {
  const { t } = await getServerI18n();
  const isLocalMailSink = !isSmtpTransportEnabled();
  const showSinkPath =
    isLocalMailSink &&
    process.env.VERCEL !== "1" &&
    process.env.BSL_MAIL_SINK_DISABLE_DISK !== "true" &&
    (process.env.NODE_ENV !== "production" ||
      process.env.BSL_DEMO_MODE === "true");
  const rawRelPath = showSinkPath
    ? path.relative(process.cwd(), getMailSinkDir()).replace(/\\/g, "/")
    : null;
  const mailSinkDisplayPath =
    rawRelPath && !rawRelPath.startsWith("..") ? rawRelPath : showSinkPath ? ".data/mail-sink" : null;

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-3">
          <ThemedMarraLogo variant="full" size="md" alt={t.brand.name} />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
              {t.auth.forgotPasswordTitle}
            </h1>
            <p className="text-base text-muted-foreground">
              {t.auth.forgotPasswordSubtitle}
            </p>
          </div>
        </div>
        <ForgotPasswordForm
          t={t}
          isLocalMailSink={isLocalMailSink}
          mailSinkDisplayPath={mailSinkDisplayPath}
        />
        <TelegramSupportLink t={t} variant="auth" />
      </div>
    </div>
  );
}
