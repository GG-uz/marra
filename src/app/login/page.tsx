import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "@/components/auth/login-form";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";
import { ThemedMarraLogo } from "@/components/brand/themed-marra-logo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata({
    ru: { title: "Вход" },
    uz: { title: "Kiriş" },
  });
}

export default async function LoginPage() {
  const [{ t }, user] = await Promise.all([getServerI18n(), getCurrentUser()]);
  if (user) {
    if (user.role === "SUPER_ADMIN") redirect("/admin");
    if (user.role === "ORGANIZER") redirect("/organizer");
    redirect("/dashboard");
  }

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-3">
          <ThemedMarraLogo variant="full" size="md" alt={t.brand.name} />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
              {t.auth.loginTitle}
            </h1>
            <p className="text-base text-muted-foreground">
              {t.auth.loginSubtitle}
            </p>
          </div>
        </div>
        <LoginForm t={t} />
        <TelegramSupportLink t={t} variant="auth" />
      </div>
    </div>
  );
}
