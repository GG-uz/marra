import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import type { OrganizationType } from "@/types/domain";
import { RegisterForm } from "@/components/auth/register-form";
import { ThemedMarraLogo } from "@/components/brand/themed-marra-logo";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(
    {
      ru: { title: "Заявка на верификацию организации" },
      uz: { title: "Taşkilotni tasdiqlaş uçun ariza" },
    },
    "/register"
  );
}

const VALID_ORG_TYPES = new Set<OrganizationType>([
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
]);

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const [{ locale, t }, sp] = await Promise.all([getServerI18n(), searchParams]);
  const rawType = (sp.type ?? "").trim().toUpperCase();
  const initialOrganizationType: OrganizationType = VALID_ORG_TYPES.has(
    rawType as OrganizationType
  )
    ? (rawType as OrganizationType)
    : "UNIVERSITY";

  return (
    <div className="bsl-container py-14">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          <ThemedMarraLogo variant="full" size="md" alt={t.brand.name} />
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
              {t.auth.registerTitle}
            </h1>
            <p className="text-base text-muted-foreground">
              {t.auth.registerSubtitle}
            </p>
          </div>
        </div>

        <section
          aria-labelledby="register-eligibility-heading"
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5 sm:p-6"
        >
          <div className="flex flex-col gap-1.5 border-l-2 border-primary pl-3.5">
            <h2
              id="register-eligibility-heading"
              className="font-display text-base font-bold text-foreground sm:text-[17px]"
            >
              {t.auth.registerStageTitle}
            </h2>
            <p className="text-sm leading-[1.55] text-muted-foreground">
              {t.auth.registerStageBody}
            </p>
            <div className="pt-0.5">
              <Link
                href="/for-organizations"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground transition-colors duration-[180ms] hover:text-primary"
              >
                <span>{t.auth.registerLearnMore}</span>
                <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <p className="text-xs font-semibold text-subtle-foreground sm:text-[13px]">
              {t.auth.registerStepsHeading}
            </p>
            <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
              {t.auth.registerSteps.map((step, index) => (
                <li
                  key={step}
                  className="flex items-start gap-2.5 text-xs leading-[1.5] text-muted-foreground sm:text-[13px]"
                >
                  <span className="tabular-nums-mono shrink-0 font-bold text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <RegisterForm
          initialOrganizationType={initialOrganizationType}
          locale={locale}
          t={t}
        />

        <TelegramSupportLink t={t} variant="auth" />
      </div>
    </div>
  );
}
