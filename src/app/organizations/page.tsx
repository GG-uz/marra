import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  GraduationCap,
} from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  listPublicOrganizations,
  type MarraOrgTypeFilter,
} from "@/lib/db/queries";
import { cn } from "@/lib/utils";
import { formatCityName } from "@/lib/constants/cities";
import { BankEmblem } from "@/components/league/bank-emblem";
import {
  DeltaBadge,
  OrgTypeBadge,
  RankTierBadge,
} from "@/components/league/rank-tier-badge";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { FilterForm, LinkPending } from "@/components/ui/nav-pending";
import { UncountedScore } from "@/components/league/uncounted-score";
import { displaySeasonName } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(
    {
      ru: { title: "Вузы, компании и школы — участники", description: "Вузы, компании, банки и школы Узбекистана в MARRA: M-рейтинг текущего сезона, команды и результаты каждой организации." },
      uz: { title: "Iştirokçi oliygohlar, kompaniyalar va maktablar", description: "MARRA'dagi Özbekiston oliygohlari, kompaniyalari, banklari va maktablari: joriy mavsum M-reytingi, jamoalar va natijalar." },
    },
    "/organizations"
  );
}

const VALID_ORG_TYPES = new Set<MarraOrgTypeFilter>([
  "ALL",
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
]);

const ORG_TYPE_TABS: MarraOrgTypeFilter[] = [
  "ALL",
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
];

function buildOrganizationsHref(params: { q?: string; orgType?: MarraOrgTypeFilter }) {
  const qs = new URLSearchParams();
  if (params.orgType && params.orgType !== "ALL") qs.set("orgType", params.orgType);
  if (params.q?.trim()) qs.set("q", params.q.trim());
  const str = qs.toString();
  return str ? `/organizations?${str}` : "/organizations";
}

export default async function OrganizationsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; orgType?: string }>;
}) {
  const [{ locale, t }, sp, user] = await Promise.all([
    getServerI18n(),
    searchParams,
    getCurrentUser(),
  ]);

  const queryText = sp.q?.trim() ?? "";
  const rawType = (sp.orgType ?? "ALL").trim().toUpperCase();
  const selectedType: MarraOrgTypeFilter = VALID_ORG_TYPES.has(
    rawType as MarraOrgTypeFilter
  )
    ? (rawType as MarraOrgTypeFilter)
    : "ALL";

  const { season, organizations } = await listPublicOrganizations({
    search: queryText,
    orgType: selectedType,
  });

  const emptyConfig = t.marra.divisionEmpty[selectedType];
  const emptyCtaHref =
    selectedType === "UNIVERSITY"
      ? "/register"
      : selectedType === "CORPORATE"
        ? "/register?type=CORPORATE"
        : selectedType === "SCHOOL"
          ? "/register?type=SCHOOL"
          : "/for-organizations";
  const EmptyIcon =
    selectedType === "CORPORATE"
      ? Building2
      : selectedType === "SCHOOL"
        ? BookOpen
        : GraduationCap;

  return (
    <div className="bsl-container py-10 sm:py-12">
      <div className="flex flex-col gap-6 border-b border-border pb-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
              {t.marra.organizationsPage.title}
            </h1>
            <p className="max-w-[60ch] text-base text-muted-foreground">
              {t.marra.organizationsPage.subtitle}
            </p>
          </div>

          <FilterForm
            action="/organizations"
            className="flex w-full max-w-md items-center gap-2"
          >
            {selectedType !== "ALL" ? (
              <input type="hidden" name="orgType" value={selectedType} />
            ) : null}
            <Input
              key={queryText}
              name="q"
              defaultValue={queryText}
              placeholder={t.marra.organizationsPage.searchPlaceholder}
              aria-label={t.marra.organizationsPage.searchPlaceholder}
            />
            <Button type="submit" variant="secondary">
              {t.common.search}
            </Button>
          </FilterForm>
        </div>

        {/* Division Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {ORG_TYPE_TABS.map((tab) => {
              const active = selectedType === tab;
              return (
                <Link
                  key={tab}
                  href={buildOrganizationsHref({ q: queryText, orgType: tab })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "bsl-pill-interactive inline-flex min-h-11 items-center rounded-[var(--radius-sm)] border sm:min-h-9 px-3 text-xs font-semibold",
                    active
                      ? "border-primary/60 bg-primary/15 text-foreground"
                      : "border-border bg-surface text-muted-foreground"
                  )}
                >
                  {t.marra.orgTypesPlural[tab]}
                  <LinkPending />
                </Link>
              );
            })}
          </div>

          {season ? (
            <span className="text-xs text-subtle-foreground">
              {t.marra.rankings.seasonLabel}:{" "}
              <strong className="font-semibold text-foreground">
                {displaySeasonName(season.name, locale)}
              </strong>
            </span>
          ) : null}
        </div>
      </div>

      {/* Division-Specific Empty State */}
      {organizations.length === 0 ? (
        <ScrollReveal
          variant="panel"
          className="mt-8 flex flex-col items-start gap-4 rounded-[var(--radius-lg)] border border-border border-l-2 border-l-primary bg-surface p-6 sm:p-8"
        >
          <div className="inline-flex size-11 items-center justify-center rounded-[var(--radius-md)] border border-border bg-background text-primary">
            <EmptyIcon className="size-5" aria-hidden="true" />
          </div>
          <div className="flex max-w-[60ch] flex-col gap-1.5">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {queryText || user
                ? t.common.noData
                : emptyConfig.title}
            </h2>
            {/* The pitch is for guests; signed-in members already know MARRA */}
            {!user ? (
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                {emptyConfig.body}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {/* Signed-in users (admins, organizers, members) don't need the "apply" CTA */}
            {!user ? (
              <Link
                href={emptyCtaHref}
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <span>{emptyConfig.cta}</span>
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            ) : null}
            {queryText || selectedType !== "ALL" ? (
              <Link
                href="/organizations"
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                <span>{t.common.resetFilters}</span>
              </Link>
            ) : null}
          </div>
        </ScrollReveal>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {organizations.map((org, index) => (
            <ScrollReveal
              key={org.id}
              variant="card"
              staggerIndex={index % 3}
              className="h-full"
            >
              <Link
                href={`/organizations/${org.slug}`}
                className="bsl-card-interactive hover-lift-card group flex h-full cursor-pointer flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6"
              >
                <div className="flex flex-col gap-3.5">
                  <div className="flex items-start gap-4">
                    <div className="shrink-0 transition-transform duration-[230ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5">
                      <BankEmblem
                        name={org.name}
                        shortName={org.shortName}
                        logoUrl={org.logoUrl}
                        size="lg"
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-lg font-bold leading-snug text-foreground group-hover:text-primary">
                          {org.name}
                        </h2>
                        <ArrowUpRight
                          className="mt-0.5 size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <OrgTypeBadge
                          type={org.type}
                          label={
                  org.corporateKind
                    ? t.marra.corporateKinds[org.corporateKind]
                    : t.marra.orgTypes[org.type]
                }
                          size="xs"
                        />
                        <RankTierBadge
                          tier={org.rankTier}
                          label={t.marra.rankTiers[org.rankTier]}
                          size="xs"
                        />
                      </div>
                      <span className="text-xs text-subtle-foreground">
                        {formatCityName(org.city, locale)}
                      </span>
                    </div>
                  </div>

                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {locale === "uz"
                      ? org.descriptionUz || org.descriptionRu
                      : org.descriptionRu}
                  </p>
                </div>

                <div className="flex flex-col gap-3 border-t border-border pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="text-[11px] text-subtle-foreground">
                        {org.overallScore > 0
                          ? t.marra.organizationsPage.overallLabel
                          : t.marra.inactiveHints.progressLabel}
                      </span>
                      {org.overallScore > 0 ? (
                        <span className="tabular-nums-mono text-xl font-extrabold text-foreground">
                          {org.overallScore} M
                        </span>
                      ) : (
                        <UncountedScore
                          matchesPlayed={org.sportsMatchesPlayed}
                          t={t}
                          className="text-base leading-[1.875rem] text-foreground"
                        />
                      )}
                    </div>
                    {org.overallScore > 0 ? (
                      <DeltaBadge delta={org.recentDelta} size="xs" />
                    ) : null}
                  </div>

                  {/* Only schools split the total into sport and olympiads */}
                  {org.type === "SCHOOL" && org.overallScore > 0 ? (
                  <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-2.5 text-xs">
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {t.marra.organizationsPage.sportsShort}
                      </span>
                      {org.activeSportsCount > 0 ? (
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {org.sportsScore} M
                        </span>
                      ) : (
                        <span className="text-[11px] text-subtle-foreground">
                          {t.marra.inactiveHints.sportsZero}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-subtle-foreground">
                        {t.marra.organizationsPage.academicsShort}
                      </span>
                      {org.activeAcademicsCount > 0 ? (
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {org.academicsScore} M
                        </span>
                      ) : (
                        <span className="text-[11px] text-subtle-foreground">
                          {t.marra.inactiveHints.academicsZero}
                        </span>
                      )}
                    </div>
                  </div>
                  ) : null}
                </div>
              </Link>
            </ScrollReveal>
          ))}
        </div>
      )}

      {/* Join CTA Banner (only for guests; the empty state already carries its own CTA) */}
      {organizations.length > 0 && !user ? (
      <ScrollReveal
        as="section"
        variant="panel"
        aria-labelledby="orgs-join-heading"
        className="mt-12 rounded-[var(--radius-lg)] border border-border border-l-2 border-l-primary bg-surface p-6 sm:p-7"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex max-w-[62ch] flex-col gap-1.5">
            <h2
              id="orgs-join-heading"
              className="font-display text-xl font-bold text-foreground sm:text-2xl"
            >
              {t.marra.organizationsPage.joinHeading}
            </h2>
            <p className="text-[15px] leading-[1.55] text-muted-foreground">
              {t.marra.organizationsPage.joinBody}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
            <Link
              href="/register"
              className={`${buttonVariants({ variant: "primary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{t.nav.register}</span>
              <ArrowRight
                className="size-4 shrink-0 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/for-organizations"
              className={`${buttonVariants({ variant: "secondary", size: "md" })} w-full sm:w-auto`}
            >
              <span>{t.marra.organizationsPage.joinLearnMore}</span>
            </Link>
          </div>
        </div>
      </ScrollReveal>
      ) : null}
    </div>
  );
}
