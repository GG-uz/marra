import { getServerI18n } from "@/i18n/server";
import { RegisterForm } from "@/components/auth/register-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const { t } = await getServerI18n();

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-bold text-foreground sm:text-4xl">
            {t.auth.registerTitle}
          </h1>
          <p className="text-base text-muted-foreground">
            {t.auth.registerSubtitle}
          </p>
        </div>
        <RegisterForm t={t} />
      </div>
    </div>
  );
}
