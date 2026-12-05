import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Building2,
  Check,
  ClipboardList,
  GraduationCap,
  Trophy,
} from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { TelegramSupportLink } from "@/components/support/telegram-support-link";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(
    {
      ru: { title: "Для организаций", description: "Экосистема MARRA для университетов, корпораций, банков и школ: спортивные лиги, академические олимпиады и единый M-рейтинг." },
      uz: { title: "Taşkilotlar uçun", description: "Universitetlar, korporatsiyalar, banklar va maktablar uçun MARRA ekotizimi: sport ligalari, akademik olimpiadalar va yagona M-reyting." },
    },
    "/for-organizations"
  );
}

export default async function ForOrganizationsPage() {
  const { t } = await getServerI18n();
  const copy = t.forOrganizationsPage;
  const divisions = t.marra.divisions;

  return (
    <div className="flex flex-col">
      {/* Positioning Hero */}
      <section className="border-b border-border bg-background py-12 lg:py-16">
        <div className="bsl-container flex flex-col gap-6">
          <h1 className="max-w-[22ch] text-balance font-display text-[clamp(2rem,3.8vw,3.15rem)] font-extrabold leading-[1.12] tracking-[-0.025em] text-foreground">
            {copy.heroTitle}
          </h1>

          <p className="max-w-[66ch] text-base leading-[1.6] text-muted-foreground sm:text-lg">
            {copy.heroLead}
          </p>

          <div className="max-w-[66ch] border-l-2 border-primary pl-4">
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
              href="/rankings"
              className={`${buttonVariants({ variant: "secondary", size: "lg" })} w-full sm:w-auto`}
            >
              <span>{copy.ctaSecondary}</span>
            </Link>
            <Link
              href="/organizations"
              className="inline-flex min-h-11 items-center justify-center px-2 text-sm font-medium text-muted-foreground transition-colors duration-[200ms] hover:text-foreground sm:justify-start"
            >
              <span>{copy.ctaBanksLink}</span>
              <ArrowRight className="ml-1.5 size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* MARRA 3 Divisions Showcase */}
      <section
        aria-labelledby="ecosystem-divisions-heading"
        className="bsl-container py-14 lg:py-16"
      >
        <ScrollReveal
          variant="heading"
          className="mb-8 border-b border-border pb-4"
        >
          <h2
            id="ecosystem-divisions-heading"
            className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
          >
            {divisions.heading}
          </h2>
          <p className="mt-2 max-w-[66ch] text-sm text-muted-foreground sm:text-[15px]">
            {divisions.subtitle}
          </p>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {(
            [
              { key: "UNIVERSITY", badgeVariant: "success" },
              { key: "CORPORATE", badgeVariant: "success" },
              { key: "SCHOOL", badgeVariant: "warning" },
            ] as const
          ).map((meta, index) => {
            const div = divisions.byType[meta.key];
            const Icon =
              meta.key === "UNIVERSITY"
                ? GraduationCap
                : meta.key === "CORPORATE"
                  ? Building2
                  : BookOpen;
            const isPrimary = meta.key === "UNIVERSITY";
            const isComingSoon = meta.key === "SCHOOL";

            return (
              <ScrollReveal
                key={meta.key}
                variant="card"
                staggerIndex={index}
                className="h-full"
              >
                <div
                  className={`hover-lift-card group flex h-full flex-col justify-between gap-6 rounded-[var(--radius-md)] border bg-surface p-6 ${
                    isPrimary
                      ? "border-primary/55 border-t-[3px] border-t-primary"
                      : "border-border"
                  }`}
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] border ${
                          isPrimary
                            ? "border-primary/45 bg-primary/15 text-primary"
                            : "border-border bg-background text-foreground"
                        }`}
                      >
                        <Icon
                          className="size-5 transition-transform duration-[230ms] group-hover:scale-105"
                          aria-hidden="true"
                        />
                      </span>
                      <Badge variant={meta.badgeVariant}>{div.status}</Badge>
                    </div>

                    <div>
                      <h3 className="font-display text-xl font-bold text-foreground">
                        {div.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-subtle-foreground">
                        {div.tagline}
                      </p>
                    </div>

                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {div.description}
                    </p>

                    <ul className="flex flex-col gap-2.5 border-t border-border pt-4">
                      {div.points.map((pt) => (
                        <li
                          key={pt}
                          className="flex items-start gap-2.5 text-sm leading-snug text-muted-foreground"
                        >
                          <Check
                            className="mt-0.5 size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t border-border pt-4">
                    {isComingSoon ? (
                      <span
                        className={`${buttonVariants({
                          variant: "secondary",
                          size: "sm",
                        })} w-full cursor-not-allowed opacity-60`}
                        aria-disabled="true"
                      >
                        <span>{div.ctaLabel}</span>
                      </span>
                    ) : (
                      <Link
                        href={`/register?type=${meta.key}`}
                        className={`${buttonVariants({
                          variant: isPrimary ? "primary" : "secondary",
                          size: "sm",
                        })} hover-lift-text w-full`}
                      >
                        <span>{div.ctaLabel}</span>
                        <ArrowRight
                          className="size-4 shrink-0 transition-transform duration-[230ms] group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </Link>
                    )}
                    {isComingSoon ? (
                      <div className="mt-2.5">
                        <TelegramSupportLink t={t} variant="footer" />
                      </div>
                    ) : null}
                  </div>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* Organizational Benefits */}
      <section
        aria-labelledby="org-benefits-heading"
        className="border-y border-border bg-surface/40 py-14 lg:py-16"
      >
        <div className="bsl-container">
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
        </div>
      </section>

      {/* Platform Workspaces */}
      <section
        aria-labelledby="org-capabilities-heading"
        className="bsl-container py-14 lg:py-16"
      >
        <div className="mb-8 flex flex-col gap-2">
          <ScrollReveal variant="heading">
            <h2
              id="org-capabilities-heading"
              className="font-display text-2xl font-bold tracking-[-0.02em] text-foreground sm:text-3xl"
            >
              {copy.capabilitiesHeading}
            </h2>
          </ScrollReveal>
          <ScrollReveal variant="copy" delayMs={120}>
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
                className="flex h-full flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-border bg-background text-foreground">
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
      </section>

      {/* Onboarding Steps + Division Status */}
      <section
        aria-labelledby="org-onboarding-heading"
        className="border-t border-border bg-surface/40 py-14 lg:py-16"
      >
        <div className="bsl-container grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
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
            delayMs={120}
            aria-labelledby="org-roadmap-heading"
            className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-border bg-background p-6 lg:col-span-5"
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
                          : "rounded-[var(--radius-sm)] border border-[var(--color-warning)]/35 bg-[var(--color-warning-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-warning)]"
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
      <section className="bsl-container pt-12 pb-4">
        <ScrollReveal
          variant="panel"
          className="flex flex-col gap-6 rounded-[var(--radius-lg)] border border-border border-l-2 border-l-primary bg-surface p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between"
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
              href="/rankings"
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
