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
import { formatTashkentDate, formatTashkentDateTime } from "@/lib/format";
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
import {
  DeltaBadge,
  RankTierBadge,
} from "@/components/league/rank-tier-badge";
import {
  MatchStatusBadge,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import { MatchRow } from "@/components/league/match-row";
import { MarraLogo } from "@/components/brand/marra-logo";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ locale, t }, data] = await Promise.all([
    getServerI18n(),
    getMarraHomepageData(),
  ]);

  const scoreboardMatches =
    data.featuredMatches.length > 0
      ? data.featuredMatches
      : data.recentResults.slice(0, 3);

  const visibleTournaments = data.tournaments.slice(0, 4);

  return (
    <div className="flex flex-col">
      {/* Hero Section — Strictly focused on the live Inter-University Sports & Academics League */}
      <section className="flex border-b border-border bg-background lg:min-h-[calc(100dvh-72px)] lg:items-center">
        <div className="bsl-container py-12 lg:py-16">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col gap-6 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-3">
                <MarraLogo
                  variant="full"
                  theme="dark"
                  size="md"
                  alt={t.brand.name}
                  priority
                />
                <span className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-primary/45 bg-primary/10 px-3 py-1 text-xs font-semibold text-foreground">
                  <span className="bsl-live-dot text-primary" aria-hidden="true" />
                  <span>{data.season?.name ?? t.home.heroEyebrow}</span>
                </span>
              </div>

              <h1 className="max-w-[20ch] text-balance font-display text-[clamp(2.15rem,4.1vw,3.55rem)] font-extrabold leading-[1.1] tracking-[-0.025em] text-foreground">
                {t.home.heroTitle}
              </h1>

              <p className="max-w-[56ch] text-lg leading-[1.55] text-muted-foreground">
                {t.home.heroLead}
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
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
                <Link
                  href="/register"
                  className={`${buttonVariants({
                    variant: "secondary",
                    size: "lg",
                  })} w-full sm:w-auto`}
                >
                  <span>{t.home.ctaSecondary}</span>
                </Link>
              </div>

              <div className="flex flex-col gap-2 border-l-2 border-primary pl-4 text-sm text-subtle-foreground">
                <span className="font-medium text-foreground">
                  {t.home.heroLaunchStage}
                </span>
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {t.home.heroCapabilities.map((item) => (
                    <li key={item} className="inline-flex items-center gap-2">
                      <span
                        className="h-1 w-1 shrink-0 rounded-full bg-subtle-foreground/60"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-col gap-4 lg:col-span-5">
              {/* Compact Live Season Stats Strip */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3">
                  <div className="text-[11px] font-medium text-subtle-foreground">
                    {t.marra.orgTypesPlural.UNIVERSITY}
                  </div>
                  <div className="tabular-nums-mono mt-1 text-xl font-extrabold text-foreground">
                    {data.totalUniversitiesCount}
                  </div>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3">
                  <div className="text-[11px] font-medium text-subtle-foreground">
                    {t.marra.categories.SPORTS}
                  </div>
                  <div className="tabular-nums-mono mt-1 text-xl font-extrabold text-foreground">
                    {data.sportsDisciplinesCount}
                  </div>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3">
                  <div className="text-[11px] font-medium text-subtle-foreground">
                    {t.marra.categories.ACADEMICS}
                  </div>
                  <div className="tabular-nums-mono mt-1 text-xl font-extrabold text-foreground">
                    {data.academicsDisciplinesCount}
                  </div>
                </div>
              </div>

              {/* Match Center Preview */}
              <div className="flex flex-col rounded-[var(--radius-lg)] border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border px-5 py-4">
                  <h2 className="font-display text-lg font-bold text-foreground">
                    {t.home.scoreboardTitle}
                  </h2>
                  <Link
                    href="/tournaments"
                    className="text-sm font-medium text-muted-foreground hover:text-foreground"
                  >
                    {t.common.viewAll}
                  </Link>
                </div>

                {scoreboardMatches.length === 0 ? (
                  <div className="px-5 py-8 text-[15px] text-muted-foreground">
                    {t.home.scoreboardEmpty}
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {scoreboardMatches.map((m) => (
                      <Link
                        key={m.id}
                        href={`/matches/${m.id}`}
                        className={`flex flex-col gap-2.5 px-5 py-4 transition-colors duration-[230ms] hover:bg-surface-raised ${
                          m.status === "LIVE"
                            ? "border-l-2 border-l-primary bg-surface-raised/35"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-subtle-foreground">
                            {m.tournamentName}
                          </span>
                          <MatchStatusBadge status={m.status} t={t} />
                        </div>

                        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                          <span className="truncate text-right text-[15px] font-semibold text-foreground">
                            {m.homeTeamName ?? m.homePlaceholder ?? t.common.tba}
                          </span>
                          <span className="tabular-nums-mono rounded-[var(--radius-sm)] border border-border bg-background px-2.5 py-1 text-base font-bold text-foreground">
                            {m.homeScore !== null && m.awayScore !== null
                              ? `${m.homeScore} : ${m.awayScore}`
                              : "vs"}
                          </span>
                          <span className="truncate text-left text-[15px] font-semibold text-foreground">
                            {m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-subtle-foreground">
                          <span className="tabular-nums-mono">
                            {formatTashkentDateTime(m.scheduledAt, locale)}
                          </span>
                          <span className="truncate">
                            {m.venueName ?? t.common.tba}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Top Universities Leaderboard Preview */}
      <section className="bsl-container py-16">
        <ScrollReveal
          variant="heading"
          className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">
                {t.home.topUniversitiesHeading}
              </h2>
              {data.season ? (
                <Badge variant="neutral">{data.season.name}</Badge>
              ) : null}
            </div>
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
                      <DataTh>{t.marra.rankings.cols.tier}</DataTh>
                      <DataTh align="right" className="text-foreground">
                        {t.marra.rankings.cols.overallScore}
                      </DataTh>
                      <DataTh align="right">
                        {t.marra.rankings.cols.sportsScore}
                      </DataTh>
                      <DataTh align="right">
                        {t.marra.rankings.cols.academicsScore}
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
                          className={`bsl-row-interactive ${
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
                          <DataTd>
                            <RankTierBadge
                              tier={row.rankTier}
                              label={t.marra.rankTiers[row.rankTier]}
                            />
                          </DataTd>
                          <DataTd align="right" className="tabular-nums-mono">
                            <span
                              className={`text-base font-extrabold text-foreground ${
                                isLeader
                                  ? "rounded-[var(--radius-sm)] border border-primary/45 bg-[var(--color-accent-subtle)] px-2 py-0.5"
                                  : ""
                              }`}
                            >
                              {row.overallScore} M
                            </span>
                          </DataTd>
                          <DataTd align="right">
                            {row.activeSportsCount > 0 ? (
                              <span className="tabular-nums-mono text-sm font-semibold text-foreground">
                                {row.sportsScore} M
                              </span>
                            ) : (
                              <div className="flex flex-col items-end">
                                <span className="tabular-nums-mono text-sm text-subtle-foreground">
                                  0 M
                                </span>
                                <span className="text-[11px] text-subtle-foreground/85">
                                  {t.marra.inactiveHints.sportsZero}
                                </span>
                              </div>
                            )}
                          </DataTd>
                          <DataTd align="right">
                            {row.activeAcademicsCount > 0 ? (
                              <span className="tabular-nums-mono text-sm font-semibold text-foreground">
                                {row.academicsScore} M
                              </span>
                            ) : (
                              <div className="flex flex-col items-end">
                                <span className="tabular-nums-mono text-sm text-subtle-foreground">
                                  0 M
                                </span>
                                <span className="text-[11px] text-subtle-foreground/85">
                                  {t.marra.inactiveHints.academicsZero}
                                </span>
                              </div>
                            )}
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
                      className={`bsl-card-interactive flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                        isLeader
                          ? "border-primary/50 border-l-[3px] border-l-primary"
                          : "border-border border-l-[3px] border-l-border-strong"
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
                              <RankTierBadge
                                tier={row.rankTier}
                                label={t.marra.rankTiers[row.rankTier]}
                                size="xs"
                              />
                              <DeltaBadge delta={row.recentDelta} size="xs" />
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="tabular-nums-mono text-lg font-extrabold text-foreground">
                            {row.overallScore}
                          </div>
                          <div className="text-[11px] text-subtle-foreground">
                            Overall M
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs">
                        <div className="flex flex-col">
                          <span className="text-subtle-foreground">
                            {t.marra.rankings.cols.sportsScore}
                          </span>
                          {row.activeSportsCount > 0 ? (
                            <span className="tabular-nums-mono font-bold text-foreground">
                              {row.sportsScore} M
                            </span>
                          ) : (
                            <span className="text-[11px] text-subtle-foreground">
                              {t.marra.inactiveHints.sportsZero}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col">
                          <span className="text-subtle-foreground">
                            {t.marra.rankings.cols.academicsScore}
                          </span>
                          {row.activeAcademicsCount > 0 ? (
                            <span className="tabular-nums-mono font-bold text-foreground">
                              {row.academicsScore} M
                            </span>
                          ) : (
                            <span className="text-[11px] text-subtle-foreground">
                              {t.marra.inactiveHints.academicsZero}
                            </span>
                          )}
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
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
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
                      className="bsl-card-interactive group flex h-full flex-col justify-between gap-4 rounded-[var(--radius-md)] border border-border bg-background p-5"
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
                        <p className="line-clamp-2 text-sm text-muted-foreground">
                          {locale === "uz"
                            ? trn.descriptionUz || trn.descriptionRu
                            : trn.descriptionRu}
                        </p>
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
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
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

      {/* MARRA Divisions Block (below the fold): Universities, Corporate & Banks, Schools */}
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
              { key: "CORPORATE", badgeVariant: "info" },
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
                  className={`flex h-full flex-col justify-between gap-5 rounded-[var(--radius-md)] border bg-surface p-6 ${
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
                        <Icon className="size-5" aria-hidden="true" />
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
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <Link
                      href={`/register?type=${meta.key}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:text-primary"
                    >
                      <span>{div.ctaLabel}</span>
                      <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                    </Link>
                    {isPrimary ? (
                      <Link
                        href="/rankings?orgType=UNIVERSITY"
                        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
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
    </div>
  );
}
