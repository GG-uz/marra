import { getServerI18n } from "@/i18n/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const { t } = await getServerI18n();

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-lg flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-bold text-foreground sm:text-4xl">
            {t.auth.forgotPasswordTitle}
          </h1>
          <p className="text-base text-muted-foreground">
            {t.auth.forgotPasswordSubtitle}
          </p>
        </div>
        <ForgotPasswordForm t={t} />
      </div>
    </div>
  );
}
