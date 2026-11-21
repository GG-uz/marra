import type { Metadata } from "next";
import { getServerI18n } from "@/i18n/server";
import { RegisterForm } from "@/components/auth/register-form";
import { MarraLogo } from "@/components/brand/marra-logo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Заявка на верификацию банка",
};

export default async function RegisterPage() {
  const { t } = await getServerI18n();

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          <MarraLogo variant="full" theme="dark" size="md" alt={t.brand.name} />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
              {t.auth.registerTitle}
            </h1>
            <p className="text-base text-muted-foreground">
              {t.auth.registerSubtitle}
            </p>
          </div>
        </div>
        <RegisterForm t={t} />
      </div>
    </div>
  );
}
