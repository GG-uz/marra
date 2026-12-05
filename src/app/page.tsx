import type { CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  GraduationCap,
  Trophy,
} from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getMarraHomepageData } from "@/lib/db/queries";
import { getCurrentUser } from "@/lib/auth/session";
import { formatTashkentDate, formatTashkentDateTime, displaySeasonName } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { BankEmblem } from "@/components/league/bank-emblem";
import { RankBadge } from "@/components/league/rank-badge";
import { DeltaBadge } from "@/components/league/rank-tier-badge";
import {
  MatchStatusBadge,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import { MatchRow } from "@/components/league/match-row";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { HeroBackdrop } from "@/components/brand/hero-backdrop";
import { JsonLd } from "@/components/seo/json-ld";
import { SocialPhones } from "@/components/home/social-phones";
import { SOCIAL_ACCOUNTS } from "@/lib/config/social";
import { getServerLocale } from "@/i18n/server";
import { absoluteUrl, SITE_NAME, seoAlternates } from "@/lib/seo";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return seoAlternates("/", await getServerLocale());
}

const ORG_DESCRIPTION = {
  ru: "MARRA — лига вузов и компаний Узбекистана: спортивные турниры и академические олимпиады с единым M-рейтингом.",
  uz: "MARRA — Özbekiston universitetlari va kompaniyalari ligasi: sport turnirlari va akademik olimpiadalar, yagona M-reyting.",
} as const;

export default async function HomePage() {
  const [{ locale, t }, data, user] = await Promise.all([
    getServerI18n(),
    getMarraHomepageData(),
    getCurrentUser(),
  ]);

  const scoreboardMatches =
    data.featuredMatches.length > 0
      ? data.featuredMatches
      : data.recentResults.slice(0, 3);

  const featuredMatch = scoreboardMatches[0] ?? null;
  const nextMatches = scoreboardMatches.slice(1, 4);

  const visibleTournaments = data.tournaments.slice(0, 4);

  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "SportsOrganization",
      "@id": absoluteUrl("/#organization"),
      name: SITE_NAME,
      url: absoluteUrl("/"),
      logo: absoluteUrl("/brand/marra-app-icon-512.png"),
      image: absoluteUrl("/brand/marra-og.png"),
      description: ORG_DESCRIPTION[locale],
      sport: "Football",
      areaServed: { "@type": "Country", name: "Uzbekistan" },
      sameAs: SOCIAL_ACCOUNTS.map((a) => a.url),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": absoluteUrl("/#website"),
      name: SITE_NAME,
      url: absoluteUrl("/"),
      inLanguage: ["ru", "uz"],
      publisher: { "@id": absoluteUrl("/#organization") },
    },
  ];

  return (
    <div className="flex flex-col">
      <JsonLd data={structuredData} />
      {/* Hero — broadcast-style: one clear promise, three numbers, the featured match as the hero object */}
      <section className="relative isolate flex overflow-hidden border-b border-border bg-background lg:min-h-[calc(100dvh-72px)] lg:items-center">
        <HeroBackdrop />
        <div className="bsl-container relative z-10 py-14 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col gap-7 lg:col-span-7">
              <p className="inline-flex items-center gap-2.5 text-sm font-semibold text-muted-foreground">
                <span className="bsl-live-dot text-primary" aria-hidden="true" />
                <span>{data.season ? displaySeasonName(data.season.name, locale) : t.home.heroEyebrow}</span>
              </p>

              <h1 className="max-w-[15ch] text-balance font-display text-[clamp(2.6rem,5.6vw,4.75rem)] font-extrabold leading-[1.02] tracking-[-0.035em] text-foreground">
                {t.home.heroTitle}
              </h1>

              <p className="max-w-[40ch] text-lg leading-[1.5] text-muted-foreground sm:text-xl">
                {t.home.heroLead}
              </p>

              <div
                className="marra-rise flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
                style={{ "--rise-delay": "80ms" } as CSSProperties}
              >
                <Link
                  href="/rankings"
                  className={`${buttonVariants({ variant: "primary", size: "lg" })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaPrimary}</span>
                  <ArrowRight
                    className="size-4 shrink-0 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
                {user ? null : (
                  <Link
                    href="/register"
                    className={`${buttonVariants({ variant: "ghost", size: "lg" })} w-full sm:w-auto`}
                  >
                    <span>{t.home.ctaSecondary}</span>
                  </Link>
                )}
              </div>

              {/* Three numbers, no boxes: the season at a glance (hidden while everything is 0) */}
              {data.totalUniversitiesCount + data.totalCorporateCount + data.totalTournamentsCount > 0 ? (
              <dl
                className="marra-rise mt-2 grid max-w-[34rem] grid-cols-3 divide-x divide-border border-t border-border pt-6"
                style={{ "--rise-delay": "160ms" } as CSSProperties}
              >
                {[
                  { label: t.marra.orgTypesPlural.UNIVERSITY, value: data.totalUniversitiesCount },
                  { label: t.marra.orgTypesPlural.CORPORATE, value: data.totalCorporateCount },
                  { label: t.nav.tournaments, value: data.totalTournamentsCount },
                ].map((stat) => (
                  <div key={stat.label} className="flex flex-col-reverse justify-end gap-1.5 px-4 first:pl-0">
                    <dt className="text-xs font-medium text-subtle-foreground sm:text-sm">
                      {stat.label}
                    </dt>
                    <dd className="tabular-nums-mono text-3xl font-extrabold leading-none text-foreground sm:text-4xl">
                      {stat.value}
                    </dd>
                  </div>
                ))}
              </dl>
              ) : null}
            </div>

            {/* Featured match: the hero object */}
            <div
              className="marra-rise flex flex-col gap-3 lg:col-span-5"
              style={{ "--rise-delay": "240ms" } as CSSProperties}
            >
              <div className="flex items-center justify-between gap-3 px-1">
                <h2 className="font-display text-base font-bold text-foreground">
                  {t.home.scoreboardTitle}
                </h2>
                <Link
                  href="/tournaments"
                  className="tap-area text-sm font-medium text-muted-foreground transition-colors duration-[230ms] hover:text-foreground"
                >
                  {t.common.viewAll}
                </Link>
              </div>

              {featuredMatch ? (
                <Link
                  href={`/matches/${featuredMatch.id}`}
                  className="group relative flex flex-col gap-6 overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface p-6 shadow-[var(--shadow-surface)] transition-[border-color,transform] duration-[230ms] hover:-translate-y-0.5 hover:border-border-strong sm:p-7"
                >
                  <span
                    className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-transparent via-primary to-transparent opacity-80"
                    aria-hidden="true"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-subtle-foreground">
                      {featuredMatch.tournamentName}
                    </span>
                    <MatchStatusBadge status={featuredMatch.status} t={t} />
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
                    <TeamCrest
                      code={featuredMatch.homeTeamCode}
                      name={featuredMatch.homeTeamName ?? featuredMatch.homePlaceholder ?? t.common.tba}
                    />
                    <span className="tabular-nums-mono text-[clamp(2.25rem,4.5vw,3.25rem)] font-extrabold leading-none tracking-tight text-foreground">
                      {featuredMatch.homeScore !== null && featuredMatch.awayScore !== null
                        ? `${featuredMatch.homeScore}:${featuredMatch.awayScore}`
                        : "vs"}
                    </span>
                    <TeamCrest
                      code={featuredMatch.awayTeamCode}
                      name={featuredMatch.awayTeamName ?? featuredMatch.awayPlaceholder ?? t.common.tba}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm text-subtle-foreground">
                    <span className="tabular-nums-mono shrink-0 whitespace-nowrap">
                      {formatTashkentDateTime(featuredMatch.scheduledAt, locale)}
                    </span>
                    <span className="min-w-0 truncate">{featuredMatch.venueName ?? t.common.tba}</span>
                  </div>
                </Link>
              ) : (
                <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-6 py-10 text-[15px] text-muted-foreground">
                  {t.home.scoreboardEmpty}
                </div>
              )}

              {nextMatches.length > 0 ? (
                <ul className="flex flex-col">
                  {nextMatches.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/matches/${m.id}`}
                        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm transition-colors duration-[230ms] hover:bg-surface"
                      >
                        <span className="truncate text-right font-medium text-foreground">
                          {m.homeTeamName ?? m.homePlaceholder ?? t.common.tba}
                        </span>
                        <span className="tabular-nums-mono text-xs text-subtle-foreground">
                          {m.homeScore !== null && m.awayScore !== null
                            ? `${m.homeScore}:${m.awayScore}`
                            : formatTashkentDate(m.scheduledAt, locale)}
                        </span>
                        <span className="truncate font-medium text-foreground">
                          {m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Live Top Universities Leaderboard Preview */}
      <section className="bsl-container py-20 sm:py-24">
        <ScrollReveal
          variant="heading"
          className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
        >
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">
              {t.home.topUniversitiesHeading}
            </h2>
            <p className="max-w-[62ch] text-sm text-muted-foreground sm:text-[15px]">
              {t.home.topUniversitiesSubtitle}
            </p>
          </div>

          <Link
            href="/rankings"
            className={`${buttonVariants({ variant: "secondary", size: "sm" })} shrink-0`}
          >
            <span>{t.common.viewAll}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </ScrollReveal>

        {data.topUniversities.length === 0 ? (
          <ScrollReveal variant="copy">
            <div className="rounded-[var(--radius-md)] border border-border bg-surface px-6 py-8 text-muted-foreground">
              {t.home.topUniversitiesEmpty}
            </div>
          </ScrollReveal>
        ) : (
          <>
            {/* Desktop & Tablet Top Universities Table */}
            <ScrollReveal variant="panel" className="hidden sm:block">
              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh className="w-12">{t.marra.rankings.cols.rank}</DataTh>
                      <DataTh>{t.marra.rankings.cols.organization}</DataTh>
                      <DataTh align="right" className="text-foreground">
                        {t.marra.rankings.cols.overallScore}
                      </DataTh>
                      <DataTh align="right">
                        {t.marra.rankings.cols.delta}
                      </DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topUniversities.map((row) => {
                      const isLeader = row.rank === 1 && row.overallScore > 0;
                      return (
                        <tr
                          key={row.organizationId}
                          className={`bsl-row-interactive hover-lift-row ${
                            isLeader ? "bg-primary/[0.06]" : ""
                          }`}
                        >
                          <DataTd
                            className={
                              isLeader
                                ? "border-l-[3px] border-l-primary"
                                : "border-l-[3px] border-l-transparent"
                            }
                          >
                            <RankBadge rank={row.rank} />
                          </DataTd>
                          <DataTd>
                            <Link
                              href={`/organizations/${row.organizationSlug}`}
                              className="group inline-flex items-center gap-3 hover:text-primary"
                            >
                              <BankEmblem
                                name={row.organizationName}
                                shortName={row.shortName}
                                logoUrl={row.logoUrl}
                                size="sm"
                              />
                              <span
                                className={`text-[15px] text-foreground transition-colors group-hover:text-primary ${
                                  isLeader ? "font-bold" : "font-semibold"
                                }`}
                              >
                                {row.organizationName}
                              </span>
                              <ArrowUpRight
                                className="size-3.5 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                                aria-hidden="true"
                              />
                            </Link>
                          </DataTd>
                          <DataTd align="right" className="tabular-nums-mono">
                            <span
                              className={`text-base font-extrabold ${
                                isLeader ? "text-primary" : "text-foreground"
                              }`}
                            >
                              {row.overallScore} M
                            </span>
                          </DataTd>
                          <DataTd align="right">
                            <DeltaBadge delta={row.recentDelta} />
                          </DataTd>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
              </DataTableWrap>
            </ScrollReveal>

            {/* Mobile Top Universities Cards */}
            <div className="flex flex-col gap-2.5 sm:hidden">
              {data.topUniversities.map((row, index) => {
                const isLeader = row.rank === 1 && row.overallScore > 0;
                return (
                  <ScrollReveal
                    key={row.organizationId}
                    variant="card"
                    staggerIndex={index}
                    maxStaggerIndex={4}
                  >
                    <Link
                      href={`/organizations/${row.organizationSlug}`}
                      className={`bsl-card-interactive hover-lift-card flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                        isLeader
                          ? "border-primary/50"
                          : "border-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <RankBadge rank={row.rank} />
                          <BankEmblem
                            name={row.organizationName}
                            shortName={row.shortName}
                            logoUrl={row.logoUrl}
                            size="sm"
                          />
                          <div className="flex min-w-0 flex-col gap-1">
                            <span className="truncate font-display text-[15px] font-bold text-foreground">
                              {row.organizationName}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <DeltaBadge delta={row.recentDelta} size="xs" />
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="tabular-nums-mono text-lg font-extrabold text-foreground">
                            {row.overallScore} M
                          </div>
                        </div>
                      </div>

                    </Link>
                  </ScrollReveal>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Competitions Snapshot: Active/Upcoming Tournaments + Latest Results */}
      <section className="border-y border-border bg-surface/40 py-16">
        <div className="bsl-container grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <ScrollReveal
              variant="heading"
              className="flex items-end justify-between gap-4 border-b border-border pb-4"
            >
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {t.home.tournamentsHeading}
              </h2>
              <Link
                href="/tournaments"
                className="tap-area text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t.common.viewAll}
              </Link>
            </ScrollReveal>

            {visibleTournaments.length === 0 ? (
              <p className="text-muted-foreground">{t.home.tournamentsEmpty}</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {visibleTournaments.map((trn, index) => (
                  <ScrollReveal
                    key={trn.id}
                    variant="card"
                    staggerIndex={index}
                    maxStaggerIndex={3}
                    className="h-full"
                  >
                    <Link
                      href={`/tournaments/${trn.id}`}
                      className="bsl-card-interactive hover-lift-card group flex h-full flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-border bg-background p-5"
                    >
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-subtle-foreground">
                            {locale === "uz" ? trn.sportNameUz : trn.sportNameRu}
                          </span>
                          <TournamentStatusBadge status={trn.status} t={t} />
                        </div>
                        <h3 className="font-display text-lg font-bold leading-snug text-foreground group-hover:text-primary">
                          {trn.name}
                        </h3>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-subtle-foreground">
                        <span className="tabular-nums-mono font-semibold text-foreground">
                          {trn.approvedTeamsCount} / {trn.maxTeams}{" "}
                          {t.tournamentsPage.teams.toLowerCase()}
                        </span>
                        <span className="truncate">
                          {trn.championTeamName ??
                            formatTashkentDate(trn.startsAt, locale)}
                        </span>
                      </div>
                    </Link>
                  </ScrollReveal>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-5 lg:col-span-5">
            <ScrollReveal
              variant="heading"
              delayMs={100}
              className="flex items-end justify-between gap-4 border-b border-border pb-4"
            >
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {t.home.resultsHeading}
              </h2>
              <Link
                href="/tournaments"
                className="tap-area text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t.common.viewAll}
              </Link>
            </ScrollReveal>

            {data.recentResults.length === 0 ? (
              <p className="text-muted-foreground">{t.home.resultsEmpty}</p>
            ) : (
              <ScrollReveal variant="panel" delayMs={120}>
                <div className="flex flex-col gap-2.5 sm:gap-0 sm:overflow-hidden sm:rounded-[var(--radius-md)] sm:border sm:border-border sm:bg-background [&>a:last-child>div:first-child]:sm:border-b-0">
                  {data.recentResults.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      locale={locale}
                      t={t}
                      showTournament
                    />
                  ))}
                </div>
              </ScrollReveal>
            )}
          </div>
        </div>
      </section>

      {/* MARRA Divisions Block (below the fold): the pitch is for guests only */}
      {user ? null : (
      <section
        id="divisions"
        aria-labelledby="marra-divisions-heading"
        className="bsl-container py-16"
      >
        <ScrollReveal
          variant="heading"
          className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
        >
          <div className="flex flex-col gap-1.5">
            <h2
              id="marra-divisions-heading"
              className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl"
            >
              {t.marra.divisions.heading}
            </h2>
            <p className="max-w-[66ch] text-sm text-muted-foreground sm:text-[15px]">
              {t.marra.divisions.subtitle}
            </p>
          </div>
          <Link
            href="/for-organizations"
            className={`${buttonVariants({ variant: "secondary", size: "sm" })} shrink-0`}
          >
            <span>{t.marra.divisions.ctaAll}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {(
            [
              { key: "UNIVERSITY", badgeVariant: "success" },
              { key: "CORPORATE", badgeVariant: "success" },
              { key: "SCHOOL", badgeVariant: "warning" },
            ] as const
          ).map((meta, index) => {
            const div = t.marra.divisions.byType[meta.key];
            const Icon =
              meta.key === "UNIVERSITY"
                ? GraduationCap
                : meta.key === "CORPORATE"
                  ? Building2
                  : BookOpen;
            const isPrimary = meta.key === "UNIVERSITY";
            return (
              <ScrollReveal
                key={meta.key}
                variant="card"
                staggerIndex={index}
                className="h-full"
              >
                <div
                  className={`hover-lift-card group flex h-full flex-col justify-between gap-5 rounded-[var(--radius-md)] border bg-surface p-6 ${
                    isPrimary
                      ? "border-primary/50 border-t-[3px] border-t-primary"
                      : "border-border"
                  }`}
                >
                  <div className="flex flex-col gap-3">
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
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    {meta.key === "SCHOOL" ? (
                      <span
                        className="inline-flex cursor-not-allowed items-center gap-1.5 text-sm font-semibold text-muted-foreground"
                        aria-disabled="true"
                      >
                        <span>{div.ctaLabel}</span>
                      </span>
                    ) : (
                      <Link
                        href={`/register?type=${meta.key}`}
                        className="tap-area hover-lift-text inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-primary"
                      >
                        <span>{div.ctaLabel}</span>
                        <ArrowRight
                          className="size-4 shrink-0 transition-transform duration-[230ms] group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </Link>
                    )}
                    {meta.key !== "SCHOOL" ? (
                      <Link
                        href={`/rankings?orgType=${meta.key}`}
                        className="tap-area hover-lift-text inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        <Trophy className="size-3.5 text-primary" aria-hidden="true" />
                        <span>{t.nav.rankings}</span>
                      </Link>
                    ) : null}
                  </div>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </section>
      )}

      {/* Official social accounts: a card with one drawn phone per account,
          the phones rise above the card and are cut by its bottom edge */}
      {SOCIAL_ACCOUNTS.length > 0 ? (
        <section
          aria-labelledby="marra-social-heading"
          className="bsl-container pb-16 pt-10 sm:pb-20"
        >
          <div className="marra-social">
            <div className="marra-social-band" aria-hidden="true" />
            <div className="marra-social-card">
              <ScrollReveal
                variant="heading"
                className="flex flex-col gap-3 px-6 pb-8 pt-10 sm:px-10 lg:py-14 lg:pl-14 lg:pr-4"
              >
                <p className="text-sm font-bold uppercase tracking-[0.12em] text-primary">
                  {t.home.socialEyebrow}
                </p>
                <h2
                  id="marra-social-heading"
                  className="font-display text-[clamp(2rem,3.6vw,3rem)] font-extrabold leading-[1.05] tracking-[-0.03em] text-foreground"
                >
                  {t.home.socialTitle}{" "}
                  <span className="text-primary">{t.home.socialTitleAccent}</span>
                </h2>
                <p className="max-w-[38ch] text-base text-muted-foreground sm:text-lg">
                  {t.home.socialLead}
                </p>
              </ScrollReveal>
              <div className="marra-phones-stage">
                <SocialPhones
                  accounts={SOCIAL_ACCOUNTS}
                  copy={{
                    name: "MARRA",
                    bio: t.home.socialBio,
                    follow: t.home.socialFollow,
                    posts: t.home.socialPosts,
                    openLabel: t.home.socialOpen,
                    channel: t.home.socialChannel,
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** Broadcast-style team crest: short code in a ring above the team name. */
function TeamCrest({ code, name }: { code: string | null; name: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2.5 text-center">
      <span className="tabular-nums-mono flex size-14 items-center justify-center rounded-full border border-border-strong bg-background text-sm font-bold text-foreground sm:size-16">
        {(code ?? name).slice(0, 4)}
      </span>
      <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">
        {name}
      </span>
    </div>
  );
}
