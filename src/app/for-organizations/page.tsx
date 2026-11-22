import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Trophy,
} from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { buttonVariants } from "@/components/ui/button";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Для организаций",
  description:
    "MARRA — универсальная мультиспортивная платформа для турниров, управления командами и рейтингов. Первый этап открыт для банков Узбекистана.",
};

export default async function ForOrganizationsPage() {
  const { t } = await getServerI18n();
  const copy = t.forOrganizationsPage;

  return (
    <div className="flex flex-col">
      {/* Positioning Hero */}
      <section className="border-b border-border bg-background py-12 lg:py-16">
        <div className="bsl-container flex flex-col gap-6">
          <h1 className="max-w-[22ch] text-balance font-display text-[clamp(2rem,3.8vw,3.15rem)] font-extrabold leading-[1.12] tracking-[-0.025em] text-foreground">
            {copy.heroTitle}
          </h1>

          <p className="max-w-[64ch] text-base leading-[1.6] text-muted-foreground sm:text-lg">
            {copy.heroLead}
          </p>

          <div className="max-w-[64ch] border-l-2 border-primary pl-4">
            <p className="text-sm font-semibold text-foreground sm:text-[15px]">
              {copy.stageNoticeTitle}
            </p>
            <p className="mt-1 text-sm leading-[1.55] text-subtle-foreground">
              {copy.stageNoticeBody}
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
            <Link
              href="/register"
              className={`${buttonVariants({ variant: "primary", size: "lg" })} w-full sm:w-auto`}
            >
              <span>{copy.ctaPrimary}</span>
              <ArrowRight
                className="size-4 shrink-0 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/tournaments"
              className={`${buttonVariants({ variant: "secondary", size: "lg" })} w-full sm:w-auto`}
            >
              <span>{copy.ctaSecondary}</span>
            </Link>
            <Link
              href="/banks"
              className="inline-flex min-h-11 items-center justify-center px-2 text-sm font-medium text-muted-foreground transition-colors duration-[200ms] hover:text-foreground sm:justify-start"
            >
              <span>{copy.ctaBanksLink}</span>
              <ArrowRight className="ml-1.5 size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Organizational Benefits */}
      <section
        aria-labelledby="org-benefits-heading"
        className="bsl-container py-14 lg:py-16"
      >
        <ScrollReveal
          variant="heading"
          className="mb-8 border-b border-border pb-4"
        >
          <h2
            id="org-benefits-heading"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
          >
            {copy.benefitsHeading}
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-10">
          {copy.benefits.map((item, index) => (
            <ScrollReveal
              key={item.title}
              variant="card"
              staggerIndex={index % 2}
              className="flex flex-col gap-2 border-t border-border pt-5"
            >
              <h3 className="font-display text-lg font-bold text-foreground sm:text-xl">
                {item.title}
              </h3>
              <p className="max-w-[56ch] text-[15px] leading-[1.6] text-muted-foreground">
                {item.body}
              </p>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Real Shipped Capabilities */}
      <section
        aria-labelledby="org-capabilities-heading"
        className="border-y border-border bg-surface/40 py-14 lg:py-16"
      >
        <div className="bsl-container">
          <div className="mb-8 flex flex-col gap-2">
            <ScrollReveal variant="heading">
              <h2
                id="org-capabilities-heading"
                className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
              >
                {copy.capabilitiesHeading}
              </h2>
            </ScrollReveal>
            <ScrollReveal variant="copy" delayMs={150}>
              <p className="max-w-[64ch] text-[15px] text-subtle-foreground">
                {copy.capabilitiesLead}
              </p>
            </ScrollReveal>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {copy.workspaces.map((ws, index) => {
              const Icon =
                ws.icon === "building"
                  ? Building2
                  : ws.icon === "clipboard"
                    ? ClipboardList
                    : Trophy;
              return (
                <ScrollReveal
                  key={ws.title}
                  variant="card"
                  staggerIndex={index}
                  className="flex h-full flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-background p-6"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border bg-surface text-foreground">
                      <Icon className="size-4.5" aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs font-medium text-subtle-foreground">
                        {ws.label}
                      </span>
                      <h3 className="font-display text-lg font-bold leading-snug text-foreground">
                        {ws.title}
                      </h3>
                    </div>
                  </div>

                  <ul className="flex flex-col gap-2.5 border-t border-border pt-4">
                    {ws.points.map((pt) => (
                      <li
                        key={pt}
                        className="flex items-start gap-2.5 text-sm leading-[1.5] text-muted-foreground"
                      >
                        <span
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                          aria-hidden="true"
                        />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Onboarding Steps + Honest Launch-Stage Availability */}
      <section
        aria-labelledby="org-onboarding-heading"
        className="bsl-container py-14 lg:py-16"
      >
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <ScrollReveal variant="heading">
              <h2
                id="org-onboarding-heading"
                className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
              >
                {copy.onboardingHeading}
              </h2>
            </ScrollReveal>

            <ol className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {copy.onboardingSteps.map((step, index) => (
                <ScrollReveal
                  key={step.title}
                  as="li"
                  variant="card"
                  staggerIndex={index % 2}
                  className="flex flex-col gap-2 border-t border-border pt-4"
                >
                  <span className="tabular-nums-mono text-2xl font-bold leading-none text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-display text-lg font-bold leading-snug text-foreground">
                    {step.title}
                  </h3>
                  <p className="text-sm leading-[1.55] text-muted-foreground">
                    {step.body}
                  </p>
                </ScrollReveal>
              ))}
            </ol>
          </div>

          <ScrollReveal
            as="aside"
            variant="panel"
            delayMs={160}
            aria-labelledby="org-roadmap-heading"
            className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-border bg-surface p-6 lg:col-span-5"
          >
            <h2
              id="org-roadmap-heading"
              className="font-display text-xl font-bold text-foreground"
            >
              {copy.roadmapHeading}
            </h2>

            <div className="flex flex-col gap-3.5">
              {copy.roadmapItems.map((item) => (
                <div
                  key={item.title}
                  className="flex flex-col gap-1.5 border-t border-border pt-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[15px] font-bold text-foreground">
                      {item.title}
                    </span>
                    <span
                      className={
                        item.open
                          ? "rounded-[var(--radius-sm)] border border-[var(--color-success)]/35 bg-[var(--color-success-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--color-success)]"
                          : "rounded-[var(--radius-sm)] border border-border bg-background px-2 py-0.5 text-xs font-medium text-subtle-foreground"
                      }
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="text-xs leading-[1.5] text-subtle-foreground sm:text-[13px]">
                    {item.note}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-1 flex flex-col gap-2 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground sm:text-sm">
                {copy.roadmapSupportNote}
              </p>
              <TelegramSupportLink t={t} variant="footer" />
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Closing CTA Band */}
      <section className="bsl-container pb-4">
        <ScrollReveal
          variant="panel"
          className="flex flex-col gap-6 rounded-[var(--radius-lg)] border border-border bg-surface p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex max-w-[58ch] flex-col gap-1.5">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {copy.closingTitle}
            </h2>
            <p className="text-[15px] leading-[1.55] text-muted-foreground">
              {copy.closingBody}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/register"
              className={`${buttonVariants({ variant: "primary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{copy.ctaPrimary}</span>
              <ArrowRight
                className="size-4 shrink-0 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/tournaments"
              className={`${buttonVariants({ variant: "secondary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{copy.ctaSecondary}</span>
            </Link>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
}
