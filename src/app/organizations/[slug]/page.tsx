import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookOpen,
  Calendar,
  ExternalLink,
  History,
  MapPin,
  Trophy,
  Users,
} from "lucide-react";
import { getServerI18n, getServerLocale } from "@/i18n/server";
import { JsonLd } from "@/components/seo/json-ld";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  marraOrganizationRef,
  seoAlternates,
} from "@/lib/seo";
import { getOrganizationProfile, listSeasons } from "@/lib/db/queries";
import { formatTashkentDate, formatTashkentDateTime, displaySeasonName } from "@/lib/format";
import { isSafeHttpUrl } from "@/lib/validation/schemas";
import { cn } from "@/lib/utils";
import { formatCityName } from "@/lib/constants/cities";
import { BankEmblem } from "@/components/league/bank-emblem";
import {
  DeltaBadge,
  OrgTypeBadge,
  RankTierBadge,
} from "@/components/league/rank-tier-badge";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { LinkPending } from "@/components/ui/nav-pending";
import { UncountedScore } from "@/components/league/uncounted-score";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

const getCachedOrganizationProfile = cache(
  (slugOrId: string, seasonId?: string) =>
    getOrganizationProfile(slugOrId, seasonId)
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getServerLocale()]);
  const profile = await getCachedOrganizationProfile(slug);
  if (!profile) {
    return { title: locale === "uz" ? "Taşkilot profili" : "Профиль организации" };
  }
  const org = profile.organization;
  const own =
    locale === "uz" ? org.descriptionUz || org.descriptionRu : org.descriptionRu;
  return {
    title: org.name,
    description:
      own ||
      (locale === "uz"
        ? `${org.name} (${org.shortName}) MARRAda: M-reyting, jamoalar va natijalar.`
        : `${org.name} (${org.shortName}) в MARRA: M-рейтинг, команды и результаты.`),
    ...seoAlternates(`/organizations/${org.slug}`, locale),
  };
}

export default async function OrganizationProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ season?: string; seasonId?: string }>;
}) {
  const [{ locale, t }, { slug }, sp, seasons] = await Promise.all([
    getServerI18n(),
    params,
    searchParams,
    listSeasons(),
  ]);

  const requestedSeason = sp.seasonId ?? sp.season;
  const validSeasonId = requestedSeason
    ? seasons.find(
        (s) => s.id === requestedSeason || s.slug === requestedSeason
      )?.id
    : undefined;

  const profile = await getCachedOrganizationProfile(slug, validSeasonId);
  if (!profile) notFound();

  const {
    organization,
    season,
    currentRatings,
    teams,
    recentLedger,
    trophiesAndPlacements,
    pastSeasons,
  } = profile;
  // Only schools add olympiads (50/50): universities (for now) and
  // corporates are ranked on sports only.
  const isSportsOnly = organization.type !== "SCHOOL";
  const isCounted = currentRatings.overallScore > 0;
  const sportsMatchesPlayed = Math.max(
    0,
    ...currentRatings.sports.map((d) => d.ratedEventsCount)
  );

  const description =
    locale === "uz"
      ? organization.descriptionUz || organization.descriptionRu
      : organization.descriptionRu;

  const p = t.marra.profile;

  const orgPath = `/organizations/${organization.slug}`;
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type":
        organization.type === "UNIVERSITY"
          ? "CollegeOrUniversity"
          : organization.type === "SCHOOL"
            ? "School"
            : "Corporation",
      name: organization.name,
      alternateName: organization.shortName,
      url: absoluteUrl(orgPath),
      ...(organization.logoUrl ? { logo: absoluteUrl(organization.logoUrl) } : {}),
      ...(description ? { description } : {}),
      ...(organization.websiteUrl && isSafeHttpUrl(organization.websiteUrl)
        ? { sameAs: [organization.websiteUrl] }
        : {}),
      address: {
        "@type": "PostalAddress",
        addressLocality: formatCityName(organization.city, locale),
        addressCountry: "UZ",
      },
      memberOf: marraOrganizationRef(),
    },
    breadcrumbJsonLd([
      { name: "MARRA", path: "/" },
      { name: t.nav.organizations, path: "/organizations" },
      { name: organization.name, path: orgPath },
    ]),
  ];

  return (
    <div className="bsl-container py-8 sm:py-12">
      <JsonLd data={structuredData} />
      {/* Top Navigation & Season Switcher */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link
            href="/rankings"
            className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            <span>{p.backToRankings}</span>
          </Link>
          <span className="text-border-strong" aria-hidden="true">
            /
          </span>
          <Link
            href="/organizations"
            className="font-medium text-subtle-foreground hover:text-foreground"
          >
            {p.backToOrganizations}
          </Link>
        </div>

        {seasons.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-subtle-foreground">{p.seasonSwitchLabel}:</span>
            {seasons.map((s) => {
              const active = season?.id === s.id;
              return (
                <Link
                  key={s.id}
                  href={`/organizations/${organization.slug}?season=${s.slug}`}
                  className={cn(
                    "bsl-pill-interactive rounded-[var(--radius-sm)] border px-2.5 py-1 font-semibold",
                    active
                      ? "border-primary/60 bg-primary/15 text-foreground"
                      : "border-border bg-surface text-muted-foreground"
                  )}
                >
                  {s.year}
                  <LinkPending />
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Organization Header */}
      <section className="flex flex-col gap-6 border-b border-border pb-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4 sm:gap-5">
            <BankEmblem
              name={organization.name}
              shortName={organization.shortName}
              logoUrl={organization.logoUrl}
              size="lg"
            />
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <OrgTypeBadge
                  type={organization.type}
                  label={
                  organization.corporateKind
                    ? t.marra.corporateKinds[organization.corporateKind]
                    : t.marra.orgTypes[organization.type]
                }
                />
                <Badge variant="success">{t.common.verified}</Badge>
                {season ? (
                  <Badge variant="neutral">{displaySeasonName(season.name, locale)}</Badge>
                ) : null}
              </div>

              <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl lg:text-5xl">
                {organization.name}
              </h1>

              {description ? (
                <p className="max-w-[66ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                  {description}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-sm text-subtle-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="size-4 shrink-0" aria-hidden="true" />
                  <span>{formatCityName(organization.city, locale)}</span>
                </span>
                {organization.websiteUrl &&
                isSafeHttpUrl(organization.websiteUrl) ? (
                  <a
                    href={organization.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-foreground underline underline-offset-4 hover:text-primary"
                  >
                    <span>{t.banksPage.website}</span>
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          {/* Current Season Rank Tier Showcase */}
          <div className="flex shrink-0 flex-row items-center justify-between gap-4 rounded-[var(--radius-md)] border border-primary/45 bg-surface px-5 py-4 lg:flex-col lg:items-end">
            <div className="flex flex-col lg:items-end">
              <span className="text-xs font-medium text-subtle-foreground">
                {p.seasonRankLabel}
              </span>
              <span className="tabular-nums-mono mt-0.5 font-display text-2xl font-extrabold text-foreground sm:text-3xl">
                {currentRatings.overallRank !== null &&
                currentRatings.overallScore > 0
                  ? `#${currentRatings.overallRank}`
                  : p.unranked}
              </span>
            </div>
            <RankTierBadge
              tier={currentRatings.rankTier}
              label={t.marra.rankTiers[currentRatings.rankTier]}
              size="md"
            />
          </div>
        </div>

        {/* 3 Score Summary Cards: Overall / Sports (50%) / Academics (50%) */}
        <div
          className={cn(
            "grid grid-cols-1 gap-4",
            !isSportsOnly ? "md:grid-cols-3" : isCounted ? "md:grid-cols-2" : null
          )}
        >
          {/* Overall Card */}
          <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-primary/50 border-t-[3px] border-t-primary bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {isCounted ? p.overallCardLabel : t.marra.inactiveHints.progressLabel}
              </span>
              <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />
            </div>
            {isCounted ? (
              <div className="tabular-nums-mono font-display text-3xl font-extrabold text-foreground sm:text-4xl">
                {currentRatings.overallScore}{" "}
                <span className="text-base font-semibold text-subtle-foreground">
                  M
                </span>
              </div>
            ) : (
              <UncountedScore
                matchesPlayed={sportsMatchesPlayed}
                t={t}
                className="text-2xl font-extrabold text-foreground sm:text-3xl"
              />
            )}
            <div
              className={cn(
                "text-subtle-foreground",
                isCounted ? "text-xs" : "max-w-[70ch] text-sm"
              )}
            >
              {isCounted
                ? isSportsOnly
                  ? p.overallShare
                  : p.overallShareSchool
                : isSportsOnly
                  ? t.marra.inactiveHints.note
                  : t.marra.inactiveHints.noteSchool}
            </div>
          </div>

          {/* Sports Half Card (repeats the progress above until something is counted) */}
          {isSportsOnly && !isCounted ? null : (
          <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {isSportsOnly ? p.sportsCardLabelSportsOnly : p.sportsCardLabel}
              </span>
              <Award className="size-4 shrink-0 text-subtle-foreground" aria-hidden="true" />
            </div>
            <div
              className={cn(
                "tabular-nums-mono font-display text-3xl font-extrabold sm:text-4xl",
                currentRatings.activeSportsCount > 0
                  ? "text-foreground"
                  : "text-subtle-foreground"
              )}
            >
              {currentRatings.sportsScore}{" "}
              <span className="text-base font-semibold text-subtle-foreground">
                M
              </span>
            </div>
            <div className="text-xs">
              {currentRatings.activeSportsCount > 0 ? (
                <span className="text-subtle-foreground">
                  {p.activeCountPrefix}{" "}
                  <strong className="tabular-nums-mono text-foreground">
                    {currentRatings.activeSportsCount}
                  </strong>
                  {currentRatings.sportsBreakdown
                    ? ` / ${currentRatings.sportsBreakdown.totalDisciplinesInCategory}`
                    : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-subtle-foreground">
                  {t.marra.inactiveHints.sportsZero}
                </span>
              )}
            </div>
          </div>
          )}

          {/* Academics Half Card */}
          {isSportsOnly ? null : (
          <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {p.academicsCardLabel}
              </span>
              <BookOpen
                className="size-4 shrink-0 text-subtle-foreground"
                aria-hidden="true"
              />
            </div>
            <div
              className={cn(
                "tabular-nums-mono font-display text-3xl font-extrabold sm:text-4xl",
                currentRatings.activeAcademicsCount > 0
                  ? "text-foreground"
                  : "text-subtle-foreground"
              )}
            >
              {currentRatings.academicsScore}{" "}
              <span className="text-base font-semibold text-subtle-foreground">
                M
              </span>
            </div>
            <div className="text-xs">
              {currentRatings.activeAcademicsCount > 0 ? (
                <span className="text-subtle-foreground">
                  {p.activeCountPrefix}{" "}
                  <strong className="tabular-nums-mono text-foreground">
                    {currentRatings.activeAcademicsCount}
                  </strong>
                  {currentRatings.academicsBreakdown
                    ? ` / ${currentRatings.academicsBreakdown.totalDisciplinesInCategory}`
                    : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-subtle-foreground">
                  {t.marra.inactiveHints.academicsZero}
                </span>
              )}
            </div>
          </div>
          )}
        </div>
      </section>

      {/* Discipline Breakdown: Sports & Academics Side-by-Side / Stacked */}
      <section
        className={cn(
          "mt-10 grid grid-cols-1 gap-8",
          isSportsOnly ? null : "lg:grid-cols-2"
        )}
      >
        {/* Sports Disciplines */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {p.sportsDisciplinesHeading}
            </h2>
            <span className="tabular-nums-mono text-xs text-subtle-foreground">
              {currentRatings.sports.length}
            </span>
          </div>

          {currentRatings.sports.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-6 text-sm text-muted-foreground">
              {p.noSportsRatings}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {currentRatings.sports.map((d) => {
                const progressPct = Math.min(
                  100,
                  Math.round(
                    (d.ratedEventsCount / Math.max(1, d.activityThreshold)) * 100
                  )
                );
                return (
                  <div
                    key={d.id}
                    className="flex flex-col gap-3.5 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Link
                          href={`/rankings?mode=discipline&disciplineId=${d.disciplineSlug}`}
                          className="group inline-flex items-center gap-1.5 font-display text-lg font-bold text-foreground hover:text-primary"
                        >
                          <span>
                            {locale === "uz"
                              ? d.disciplineNameUz
                              : d.disciplineNameRu}
                          </span>
                          <ArrowUpRight
                            className="size-3.5 text-subtle-foreground group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RankTierBadge
                            tier={d.rankTier}
                            label={t.marra.rankTiers[d.rankTier]}
                            size="xs"
                          />
                          <Badge
                            variant={d.isActiveForOverall ? "success" : "neutral"}
                            className="px-2 py-0.5 text-[11px]"
                          >
                            {d.isActiveForOverall
                              ? t.marra.inactiveHints.activeBadge
                              : t.marra.inactiveHints.pendingBadge}
                          </Badge>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="tabular-nums-mono text-2xl font-extrabold text-foreground">
                          {d.ratingM}{" "}
                          <span className="text-xs font-semibold text-subtle-foreground">
                            M
                          </span>
                        </div>
                        <div className="tabular-nums-mono text-xs text-subtle-foreground">
                          {p.peakLabel}: {d.peakRatingM} M
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="tabular-nums-mono">
                        {p.recordLabel}:{" "}
                        <strong className="text-foreground">
                          {d.wins} / {d.draws} / {d.losses}
                        </strong>
                      </span>
                      <span className="tabular-nums-mono">
                        {p.thresholdLabel}:{" "}
                        <strong className="text-foreground">
                          {d.ratedEventsCount} / {d.activityThreshold}{" "}
                          {p.matchesProgressUnit}
                        </strong>
                      </span>
                    </div>

                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-background"
                      aria-hidden="true"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-300",
                          d.isActiveForOverall
                            ? "bg-[var(--color-success)]"
                            : "bg-primary/70"
                        )}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Academics Disciplines */}
        {isSportsOnly ? null : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {p.academicsDisciplinesHeading}
            </h2>
            <span className="tabular-nums-mono text-xs text-subtle-foreground">
              {currentRatings.academics.length}
            </span>
          </div>

          {currentRatings.academics.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-border bg-surface px-5 py-6 text-sm text-muted-foreground">
              {p.noAcademicsRatings}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {currentRatings.academics.map((d) => {
                const progressPct = d.isActiveForOverall
                  ? 100
                  : Math.min(
                      99,
                      Math.round(
                        (d.ratedEventsCount /
                          Math.max(1, d.activityThreshold)) *
                          100
                      )
                    );
                return (
                  <div
                    key={d.id}
                    className="flex flex-col gap-3.5 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <Link
                          href={`/rankings?mode=discipline&disciplineId=${d.disciplineSlug}`}
                          className="group inline-flex items-center gap-1.5 font-display text-lg font-bold text-foreground hover:text-primary"
                        >
                          <span>
                            {locale === "uz"
                              ? d.disciplineNameUz
                              : d.disciplineNameRu}
                          </span>
                          <ArrowUpRight
                            className="size-3.5 text-subtle-foreground group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </Link>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <RankTierBadge
                            tier={d.rankTier}
                            label={t.marra.rankTiers[d.rankTier]}
                            size="xs"
                          />
                          <Badge
                            variant={d.isActiveForOverall ? "success" : "neutral"}
                            className="px-2 py-0.5 text-[11px]"
                          >
                            {d.isActiveForOverall
                              ? t.marra.inactiveHints.activeBadge
                              : t.marra.inactiveHints.pendingBadge}
                          </Badge>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="tabular-nums-mono text-2xl font-extrabold text-foreground">
                          {d.ratingM}{" "}
                          <span className="text-xs font-semibold text-subtle-foreground">
                            M
                          </span>
                        </div>
                        <div className="tabular-nums-mono text-xs text-subtle-foreground">
                          {p.peakLabel}: {d.peakRatingM} M
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>{t.marra.scoringModes[d.defaultScoringMode]}</span>
                      <span className="tabular-nums-mono">
                        {p.thresholdLabel}:{" "}
                        <strong className="text-foreground">
                          {d.ratedEventsCount} / {d.activityThreshold}{" "}
                          {p.olympiadsProgressUnit}
                        </strong>
                      </span>
                    </div>

                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-background"
                      aria-hidden="true"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-300",
                          d.isActiveForOverall
                            ? "bg-[var(--color-success)]"
                            : "bg-primary/70"
                        )}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </section>

      {/* Transparent Rating Ledger (History) */}
      <section className="mt-12 flex flex-col gap-4">
        <ScrollReveal
          variant="heading"
          className="flex flex-col gap-1 border-b border-border pb-3"
        >
          <div className="flex items-center gap-2">
            <History className="size-5 text-primary" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {p.ledgerHeading}
            </h2>
          </div>
          <p className="text-sm text-subtle-foreground">{p.ledgerSubtitle}</p>
        </ScrollReveal>

        {recentLedger.length === 0 ? (
          <EmptyState message={p.ledgerEmpty} />
        ) : (
          <>
            <div className="hidden sm:block">
              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh>{p.ledgerCols.date}</DataTh>
                      <DataTh>{p.ledgerCols.discipline}</DataTh>
                      <DataTh>{p.ledgerCols.source}</DataTh>
                      <DataTh align="right">{p.ledgerCols.change}</DataTh>
                      <DataTh align="right">{p.ledgerCols.delta}</DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {recentLedger.map((entry) => (
                      <tr key={entry.id} className="bsl-row-interactive hover-lift-row">
                        <DataTd className="tabular-nums-mono whitespace-nowrap text-xs text-subtle-foreground">
                          {formatTashkentDateTime(entry.createdAt, locale)}
                        </DataTd>
                        <DataTd className="text-sm font-semibold text-foreground">
                          {locale === "uz"
                            ? entry.disciplineNameUz
                            : entry.disciplineNameRu}
                        </DataTd>
                        <DataTd>
                          <Badge
                            variant={
                              entry.sourceType === "SEASON_RESET"
                                ? "warning"
                                : entry.sourceType === "NON_ELO_TOURNAMENT"
                                  ? "info"
                                  : "neutral"
                            }
                            className="px-2 py-0.5 text-xs"
                          >
                            {t.marra.ledgerSources[entry.sourceType]}
                          </Badge>
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono whitespace-nowrap text-sm text-muted-foreground"
                        >
                          {entry.ratingBefore} →{" "}
                          <strong className="text-foreground">
                            {entry.ratingAfter} M
                          </strong>
                        </DataTd>
                        <DataTd align="right">
                          <DeltaBadge delta={entry.delta} />
                        </DataTd>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataTableWrap>
            </div>

            <div className="flex flex-col gap-2 sm:hidden">
              {recentLedger.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {locale === "uz"
                        ? entry.disciplineNameUz
                        : entry.disciplineNameRu}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t.marra.ledgerSources[entry.sourceType]}
                    </span>
                    <span className="tabular-nums-mono text-[11px] text-subtle-foreground">
                      {formatTashkentDateTime(entry.createdAt, locale)}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <DeltaBadge delta={entry.delta} size="xs" />
                    <span className="tabular-nums-mono text-xs text-muted-foreground">
                      {entry.ratingBefore} → {entry.ratingAfter}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Trophies / Placements + Official Teams + Past Seasons */}
      <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Trophies & Placements */}
        <section className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <Trophy className="size-5 text-primary" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {p.trophiesHeading}
            </h2>
          </div>

          {trophiesAndPlacements.length === 0 ? (
            <EmptyState message={p.trophiesEmpty} />
          ) : (
            <div className="flex flex-col gap-2.5">
              {trophiesAndPlacements.map((item) => (
                <Link
                  key={item.id}
                  href={`/tournaments/${item.tournamentId}`}
                  className="bsl-card-interactive hover-lift-card group flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3.5"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "tabular-nums-mono inline-flex rounded-[var(--radius-sm)] px-2 py-0.5 text-xs font-extrabold",
                          item.placement === 1
                            ? "bg-primary text-primary-foreground"
                            : item.placement <= 3
                              ? "border border-border-strong bg-surface-raised text-foreground"
                              : "border border-border bg-background text-muted-foreground"
                        )}
                      >
                        #{item.placement}
                      </span>
                      <span className="font-display text-sm font-bold text-foreground group-hover:text-primary sm:text-[15px]">
                        {item.tournamentName}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-subtle-foreground">
                      <span>
                        {locale === "uz"
                          ? item.disciplineNameUz
                          : item.disciplineNameRu}
                      </span>
                      <span>·</span>
                      <span>{t.marra.tiers[item.tier]}</span>
                      <span>·</span>
                      <span>{displaySeasonName(item.seasonName, locale)}</span>
                      <span>·</span>
                      <span className="tabular-nums-mono">
                        {formatTashkentDate(item.awardedAt, locale)}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {item.score !== null ? (
                      <span className="tabular-nums-mono text-xs text-muted-foreground">
                        {p.scoreLabel}:{" "}
                        <strong className="text-foreground">{item.score}</strong>
                      </span>
                    ) : null}
                    {item.pointsAwarded > 0 ? (
                      <DeltaBadge delta={item.pointsAwarded} size="xs" />
                    ) : null}
                    <ArrowUpRight
                      className="size-4 text-subtle-foreground group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Official Teams & Past Seasons Archive */}
        <div className="flex flex-col gap-8 lg:col-span-5">
          {/* Official Teams */}
          <section className="flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Users className="size-5 text-primary" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold text-foreground">
                {p.teamsHeading}
              </h2>
            </div>

            {teams.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-5 text-sm text-muted-foreground">
                {p.noTeams}
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {teams.map((team) => (
                  <div
                    key={team.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3.5"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-display text-[15px] font-bold text-foreground">
                        {team.name}
                      </span>
                      <span className="text-xs text-subtle-foreground">
                        {locale === "uz"
                          ? team.disciplineNameUz
                          : team.disciplineNameRu}
                      </span>
                    </div>
                    <span className="tabular-nums-mono shrink-0 text-xs font-medium text-muted-foreground">
                      {team.playersCount} {t.tournamentsPage.playersUnit}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Past Seasons Summary */}
          <section className="flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Calendar className="size-5 text-primary" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold text-foreground">
                {p.pastSeasonsHeading}
              </h2>
            </div>

            {pastSeasons.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-5 text-sm text-muted-foreground">
                {p.pastSeasonsEmpty}
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {pastSeasons.map((ps) => (
                  <Link
                    key={ps.seasonId}
                    href={`/organizations/${organization.slug}?season=${ps.seasonSlug}`}
                    className="bsl-card-interactive hover-lift-card flex flex-col gap-2.5 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-foreground">
                        {displaySeasonName(ps.seasonName, locale)}
                      </span>
                      <Badge variant={ps.isActive ? "success" : "neutral"}>
                        {ps.year}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-t border-border pt-2.5 text-xs">
                      <div className="flex flex-col">
                        <span className="text-subtle-foreground">
                          {p.avgRatingLabel}
                        </span>
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {ps.avgRatingM} M
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-subtle-foreground">
                          {p.eventsLabel}
                        </span>
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {ps.totalRatedEvents}
                        </span>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-subtle-foreground">
                          {p.podiumsLabel}
                        </span>
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {ps.podiums}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
