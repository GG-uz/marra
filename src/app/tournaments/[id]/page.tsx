import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Info, Trophy } from "lucide-react";
import { getServerI18n, getServerLocale } from "@/i18n/server";
import { JsonLd } from "@/components/seo/json-ld";
import {
  absoluteUrl,
  breadcrumbJsonLd,
  eventLocationJsonLd,
  marraOrganizationRef,
  seoAlternates,
} from "@/lib/seo";
import { getCurrentUser } from "@/lib/auth/session";
import { TournamentSponsor } from "@/components/league/tournament-sponsor";
import { SponsorEditor } from "@/components/admin/sponsor-editor";
import { getTournamentDetail } from "@/lib/db/queries";
import {
  NON_ELO_TIER_PRESETS,
  normalizeRankingPolicy,
} from "@/lib/domain/non-elo-engine";
import { formatTashkentDate, displaySeasonName } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import {
  MatchStatusBadge,
  TournamentMarraBadges,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import { BankEmblem } from "@/components/league/bank-emblem";
import { RankBadge } from "@/components/league/rank-badge";
import {
  DeltaBadge,
  OrgTypeBadge,
} from "@/components/league/rank-tier-badge";
import { StandingsTable } from "@/components/league/standings-table";
import { KnockoutBracket } from "@/components/league/knockout-bracket";
import { MatchRow } from "@/components/league/match-row";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { Tooltip } from "@/components/ui/tooltip";
import type { OrganizationType } from "@/types/domain";

export const dynamic = "force-dynamic";

const getCachedTournamentDetail = cache((idOrSlug: string) =>
  getTournamentDetail(idOrSlug)
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const [{ id }, locale] = await Promise.all([params, getServerLocale()]);
  const fallback = { title: locale === "uz" ? "Turnir" : "Турнир" };
  try {
    const detail = await getCachedTournamentDetail(id);
    if (!detail) return fallback;
    const tr = detail.tournament;
    const own =
      locale === "uz" ? tr.descriptionUz || tr.descriptionRu : tr.descriptionRu;
    const sport = locale === "uz" ? tr.sportNameUz : tr.sportNameRu;
    const season = displaySeasonName(tr.seasonName, locale);
    return {
      title: tr.name,
      description:
        own ||
        (locale === "uz"
          ? `${tr.name}: ${sport}, ${season}. MARRA turniri jadvali, natijalari va örinlari.`
          : `${tr.name}: ${sport}, ${season}. Расписание, результаты и места турнира MARRA.`),
      ...seoAlternates(`/tournaments/${tr.slug}`, locale),
    };
  } catch {
    return fallback;
  }
}

interface OlympiadStandingDisplayRow {
  key: string;
  placement: number;
  organizationId: string;
  organizationName: string;
  organizationShortName: string;
  organizationSlug: string;
  organizationType: OrganizationType;
  organizationLogoUrl: string | null;
  teamName: string | null;
  score: number | null;
  pointsAwarded: number | null;
}

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ locale, t }, { id }, user] = await Promise.all([
    getServerI18n(),
    params,
    getCurrentUser(),
  ]);
  const detail = await getCachedTournamentDetail(id);
  if (!detail) notFound();

  const {
    tournament,
    entries,
    groups,
    matches,
    knockoutMatches,
    awards,
    placements,
  } = detail;
  const approvedEntries = entries.filter((e) => e.status === "APPROVED");
  const canApplyFromBank =
    user?.role === "ORG_MANAGER" &&
    Boolean(user.bankId) &&
    !tournament.archivedAt &&
    tournament.status === "REGISTRATION_OPEN";

  const isOlympiadOrNonElo =
    tournament.scoringMode === "NON_ELO" ||
    tournament.disciplineCategory === "ACADEMICS";

  const olympiadRows: OlympiadStandingDisplayRow[] =
    placements.length > 0
      ? placements.map((p) => ({
          key: p.id,
          placement: p.placement,
          organizationId: p.organizationId,
          organizationName: p.organizationName,
          organizationShortName: p.organizationShortName,
          organizationSlug: p.organizationSlug,
          organizationType: p.organizationType,
          organizationLogoUrl: p.organizationLogoUrl,
          teamName: p.teamName,
          score: p.score,
          pointsAwarded: p.pointsAwarded,
        }))
      : isOlympiadOrNonElo && awards.length > 0
        ? awards.map((a) => ({
            key: a.bankId,
            placement: a.placement,
            organizationId: a.bankId,
            organizationName: a.bankName,
            organizationShortName: a.bankShortName,
            organizationSlug: a.bankSlug,
            organizationType: a.organizationType,
            organizationLogoUrl: a.bankLogoUrl,
            teamName: a.teamName,
            score: null,
            pointsAwarded: a.pointsAwarded,
          }))
        : [];

  const hasOlympiadResults = olympiadRows.length > 0;
  const effectiveRewardPolicy = tournament.rankingPolicy.isPilotPolicy
    ? NON_ELO_TIER_PRESETS[tournament.tier]
    : normalizeRankingPolicy(tournament.rankingPolicy, tournament.tier);

  const rewardDistributionRows = [
    {
      place: 1,
      label: t.tournamentsPage.rewardPlaces.first,
      points: tournament.isRated ? effectiveRewardPolicy.champion : 0,
    },
    {
      place: 2,
      label: t.tournamentsPage.rewardPlaces.second,
      points: tournament.isRated ? effectiveRewardPolicy.runnerUp : 0,
    },
    {
      place: 3,
      label: t.tournamentsPage.rewardPlaces.third,
      points: tournament.isRated ? effectiveRewardPolicy.thirdPlace : 0,
    },
    {
      place: 4,
      label: t.tournamentsPage.rewardPlaces.fourth,
      points: tournament.isRated ? effectiveRewardPolicy.fourthPlace : 0,
    },
    {
      place: 5,
      label: t.tournamentsPage.rewardPlaces.participant,
      points: tournament.isRated ? effectiveRewardPolicy.participant : 0,
    },
  ];

  const hasBracket =
    knockoutMatches.length > 0 || Boolean(tournament.championTeamName);
  const showScheduleSection = !isOlympiadOrNonElo || matches.length > 0;
  const liveUpcomingMatches = matches.filter(
    (m) =>
      m.status === "LIVE" ||
      m.status === "SCHEDULED" ||
      m.status === "POSTPONED"
  );
  const finishedMatches = matches.filter(
    (m) => m.status === "FINISHED" || m.status === "CANCELLED"
  );
  const hasBothMatchGroups =
    liveUpcomingMatches.length > 0 && finishedMatches.length > 0;
  const hasLiveMatch = matches.some((m) => m.status === "LIVE");

  const firstGroup = groups[0] ?? null;
  const firstGroupLeader =
    firstGroup &&
    firstGroup.standings[0] &&
    firstGroup.standings[0].points > 0
      ? firstGroup.standings[0]
      : null;

  const olympiadWinner = olympiadRows[0] ?? null;

  const olympiadSectionTitle = hasOlympiadResults
    ? tournament.disciplineCategory === "ACADEMICS"
      ? t.tournamentsPage.olympiadStandingsTitle
      : t.tournamentsPage.nonEloStandingsTitle
    : t.tournamentsPage.rewardDistributionTitle;

  const quickJumpLinks = [
    ...(isOlympiadOrNonElo
      ? [{ href: "#olympiad-standings", label: olympiadSectionTitle }]
      : []),
    ...(groups.length > 0
      ? [{ href: "#standings", label: t.tournamentsPage.standings }]
      : []),
    ...(hasBracket
      ? [{ href: "#bracket", label: t.tournamentsPage.bracket }]
      : []),
    ...(showScheduleSection
      ? [{ href: "#schedule", label: t.tournamentsPage.schedule }]
      : []),
    {
      href: "#teams",
      label: `${t.tournamentsPage.teams} (${approvedEntries.length})`,
    },
    { href: "#overview", label: t.tournamentsPage.overview },
  ];

  const matchListClass =
    "flex flex-col gap-2.5 sm:gap-0 sm:overflow-hidden sm:rounded-[var(--radius-md)] sm:border sm:border-border sm:bg-background [&>a:last-child>div:first-child]:sm:border-b-0";

  const tournamentPath = `/tournaments/${tournament.slug}`;
  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "SportsEvent",
      name: tournament.name,
      url: absoluteUrl(tournamentPath),
      sport: locale === "uz" ? tournament.sportNameUz : tournament.sportNameRu,
      ...(tournament.startsAt ? { startDate: tournament.startsAt } : {}),
      ...(tournament.endsAt ? { endDate: tournament.endsAt } : {}),
      eventStatus:
        tournament.status === "CANCELLED"
          ? "https://schema.org/EventCancelled"
          : "https://schema.org/EventScheduled",
      location: eventLocationJsonLd(
        matches.map((m) => ({ name: m.venueName, city: m.venueCity }))
      ),
      organizer: marraOrganizationRef(),
      ...(approvedEntries.length > 0
        ? {
            competitor: approvedEntries.map((e) => ({
              "@type": "SportsTeam",
              name: e.teamName,
            })),
          }
        : {}),
    },
    breadcrumbJsonLd([
      { name: "MARRA", path: "/" },
      { name: t.nav.tournaments, path: "/tournaments" },
      { name: tournament.name, path: tournamentPath },
    ]),
  ];

  return (
    <div className="bsl-container py-10 sm:py-12">
      <JsonLd data={structuredData} />
      <div className="flex flex-col gap-5 border-b border-border pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5">
            <TournamentStatusBadge status={tournament.status} t={t} />
            {tournament.archivedAt ? (
              <Badge variant="neutral">{t.organizer.archivedBadge}</Badge>
            ) : null}
            <Tooltip
              content={t.tooltips.tournamentStatus}
              label={t.tournamentsPage.statusFilter}
              align="left"
            />
          </div>
          <span className="text-sm text-subtle-foreground">
            {displaySeasonName(tournament.seasonName, locale)}
          </span>
          <span className="text-sm text-subtle-foreground">
            {locale === "uz" ? tournament.sportNameUz : tournament.sportNameRu}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
            {tournament.name}
          </h1>
          {canApplyFromBank ? (
            <Link
              href="/dashboard/applications"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              {t.tournamentsPage.applyFromBank}
            </Link>
          ) : null}
        </div>

        <TournamentMarraBadges
          category={tournament.disciplineCategory}
          scoringMode={tournament.scoringMode}
          tier={tournament.tier}
          isRated={tournament.isRated}
          division={tournament.division}
          t={t}
          size="sm"
        />

        <TournamentSponsor
          name={tournament.sponsorName}
          url={tournament.sponsorUrl}
          logoUrl={tournament.sponsorLogoUrl}
          t={t}
        />

        <p className="max-w-[70ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
          {locale === "uz"
            ? tournament.descriptionUz || tournament.descriptionRu
            : tournament.descriptionRu}
        </p>

        <dl className="mt-2 grid grid-cols-2 gap-5 border-t border-border pt-6 text-sm sm:grid-cols-4 sm:gap-6">
          <div className="flex flex-col gap-1">
            <dt className="text-subtle-foreground">
              {t.tournamentsPage.formatLabel}
            </dt>
            <dd className="font-semibold text-foreground">
              {t.tournamentFormat[tournament.format]}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-subtle-foreground">
              {t.tournamentsPage.organizerLabel}
            </dt>
            <dd className="font-semibold text-foreground">
              {tournament.organizerName ?? t.common.tba}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-subtle-foreground">
              {t.tournamentsPage.rosterLimits}
            </dt>
            <dd className="tabular-nums-mono font-semibold text-foreground">
              {tournament.minRosterSize}–{tournament.maxRosterSize}{" "}
              {t.tournamentsPage.playersUnit}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-subtle-foreground">
              {t.tournamentsPage.startDate}
            </dt>
            <dd className="tabular-nums-mono font-semibold text-foreground">
              {formatTashkentDate(tournament.startsAt, locale)}
            </dd>
          </div>
        </dl>
      </div>

      {user?.role === "SUPER_ADMIN" && !tournament.archivedAt ? (
        <div className="mt-6">
          <SponsorEditor
            tournamentId={tournament.id}
            initialName={tournament.sponsorName}
            initialUrl={tournament.sponsorUrl}
            t={t}
          />
        </div>
      ) : null}

      {/* Quick-Jump Section Navigation & Live/Leader Snapshot */}
      <nav
        aria-label={t.tournamentsPage.quickJumpLabel}
        data-testid="tournament-quick-jump"
        className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          {quickJumpLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="bsl-pill-interactive rounded-[var(--radius-sm)] border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground sm:text-sm"
            >
              {item.label}
            </a>
          ))}
        </div>

        {tournament.championTeamName ||
        olympiadWinner ||
        firstGroupLeader ||
        hasLiveMatch ? (
          <div className="hidden items-center gap-3 text-xs text-muted-foreground md:inline-flex">
            {tournament.championTeamName ? (
              <span className="inline-flex items-center gap-1.5">
                <Trophy
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{t.tournamentsPage.champion}:</span>
                <strong className="font-semibold text-foreground">
                  {tournament.championTeamName}
                </strong>
              </span>
            ) : olympiadWinner ? (
              <span className="inline-flex items-center gap-1.5">
                <Trophy
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{t.tournamentsPage.champion}:</span>
                <strong className="font-semibold text-foreground">
                  {olympiadWinner.organizationName}
                </strong>
                {olympiadWinner.pointsAwarded ? (
                  <span className="tabular-nums-mono font-bold text-[var(--color-success)]">
                    (+{olympiadWinner.pointsAwarded} M)
                  </span>
                ) : null}
              </span>
            ) : firstGroupLeader && firstGroup ? (
              <span className="inline-flex items-center gap-1.5">
                <Trophy
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {tournament.format === "LEAGUE"
                    ? t.tournamentsPage.leagueTable
                    : firstGroup.name}
                  :
                </span>
                <strong className="font-semibold text-foreground">
                  {firstGroupLeader.teamName}
                </strong>
                <span className="tabular-nums-mono font-bold text-foreground">
                  ({firstGroupLeader.points} {t.common.pointsShort})
                </span>
              </span>
            ) : null}

            {hasLiveMatch ? (
              <>
                {tournament.championTeamName ||
                olympiadWinner ||
                firstGroupLeader ? (
                  <span className="text-border-strong" aria-hidden="true">
                    |
                  </span>
                ) : null}
                <MatchStatusBadge status="LIVE" t={t} />
              </>
            ) : null}
          </div>
        ) : null}
      </nav>

      {/* Olympiad / Non-Elo Final Standings OR Tier M-Points Reward Distribution */}
      {isOlympiadOrNonElo ? (
        <section
          id="olympiad-standings"
          data-testid="olympiad-standings-section"
          className="mt-10 flex scroll-mt-24 flex-col gap-5 sm:mt-12"
        >
          <ScrollReveal variant="heading" className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {olympiadSectionTitle}
              </h2>
              <Badge
                variant={
                  tournament.tier === "NATIONAL"
                    ? "warning"
                    : tournament.tier === "CITY"
                      ? "info"
                      : "neutral"
                }
              >
                {t.marra.tiers[tournament.tier]} · {tournament.tier}
              </Badge>
            </div>
            <p className="max-w-[70ch] text-sm text-muted-foreground sm:text-[15px]">
              {hasOlympiadResults
                ? t.tournamentsPage.olympiadStandingsSubtitle
                : t.tournamentsPage.rewardDistributionSubtitle}
            </p>
          </ScrollReveal>

          {hasOlympiadResults ? (
            <ScrollReveal variant="panel" delayMs={100}>
              {/* Desktop & Tablet Final Standings Table */}
              <div className="hidden sm:block">
                <DataTableWrap>
                  <DataTable>
                    <thead>
                      <tr>
                        <DataTh className="w-16">
                          {t.tournamentsPage.olympiadCols.place}
                        </DataTh>
                        <DataTh>
                          {t.tournamentsPage.olympiadCols.organization}
                        </DataTh>
                        <DataTh>{t.tournamentsPage.olympiadCols.team}</DataTh>
                        <DataTh align="right">
                          {t.tournamentsPage.olympiadCols.score}
                        </DataTh>
                        <DataTh align="right">
                          {t.tournamentsPage.olympiadCols.awardedM}
                        </DataTh>
                      </tr>
                    </thead>
                    <tbody>
                      {olympiadRows.map((row) => {
                        const isPodium = row.placement <= 3;
                        const medalRowAccent =
                          row.placement === 1
                            ? "border-l-[3px] border-l-amber-400 bg-amber-400/[0.05]"
                            : row.placement === 2
                              ? "border-l-[3px] border-l-slate-300 bg-slate-300/[0.04]"
                              : row.placement === 3
                                ? "border-l-[3px] border-l-orange-400 bg-orange-400/[0.04]"
                                : "border-l-[3px] border-l-transparent";

                        return (
                          <tr
                            key={row.key}
                            className={`bsl-row-interactive hover-lift-row ${medalRowAccent}`}
                          >
                            <DataTd>
                              <RankBadge
                                rank={row.placement}
                                highlightLeader={isPodium}
                              />
                            </DataTd>
                            <DataTd>
                              <div className="flex items-center gap-3">
                                <BankEmblem
                                  name={row.organizationName}
                                  shortName={row.organizationShortName}
                                  logoUrl={row.organizationLogoUrl}
                                  size="sm"
                                />
                                <div className="flex min-w-0 flex-col gap-1">
                                  <Link
                                    href={`/organizations/${row.organizationSlug}`}
                                    className="truncate font-semibold text-foreground transition-colors hover:text-primary"
                                  >
                                    {row.organizationName}
                                  </Link>
                                  <div>
                                    <OrgTypeBadge
                                      type={row.organizationType}
                                      label={
                                        t.marra.orgTypes[row.organizationType]
                                      }
                                      size="xs"
                                    />
                                  </div>
                                </div>
                              </div>
                            </DataTd>
                            <DataTd className="text-muted-foreground">
                              {row.teamName ?? "—"}
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono font-semibold text-foreground"
                            >
                              {row.score !== null ? row.score : "—"}
                            </DataTd>
                            <DataTd align="right">
                              <DeltaBadge
                                delta={
                                  tournament.isRated
                                    ? (row.pointsAwarded ?? 0)
                                    : 0
                                }
                              />
                            </DataTd>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </DataTableWrap>
              </div>

              {/* Mobile Final Standings Cards */}
              <div className="flex flex-col gap-2.5 sm:hidden">
                {olympiadRows.map((row) => {
                  const borderAccent =
                    row.placement === 1
                      ? "border-amber-400/50 border-l-[3px] border-l-amber-400"
                      : row.placement === 2
                        ? "border-slate-300/45 border-l-[3px] border-l-slate-300"
                        : row.placement === 3
                          ? "border-orange-400/45 border-l-[3px] border-l-orange-400"
                          : "border-border";

                  return (
                    <article
                      key={row.key}
                      className={`flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${borderAccent}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <RankBadge
                            rank={row.placement}
                            highlightLeader={row.placement <= 3}
                          />
                          <div className="flex min-w-0 flex-col gap-1">
                            <Link
                              href={`/organizations/${row.organizationSlug}`}
                              className="font-display text-[15px] font-bold leading-snug text-foreground hover:text-primary"
                            >
                              {row.organizationName}
                            </Link>
                            <OrgTypeBadge
                              type={row.organizationType}
                              label={t.marra.orgTypes[row.organizationType]}
                              size="xs"
                              className="w-fit"
                            />
                          </div>
                        </div>

                        <DeltaBadge
                          delta={
                            tournament.isRated ? (row.pointsAwarded ?? 0) : 0
                          }
                          size="xs"
                        />
                      </div>

                      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-2.5 text-xs">
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-subtle-foreground">
                            {t.tournamentsPage.olympiadCols.team}
                          </dt>
                          <dd className="truncate font-medium text-foreground">
                            {row.teamName ?? "—"}
                          </dd>
                        </div>
                        <div className="flex flex-col gap-0.5 text-right">
                          <dt className="text-subtle-foreground">
                            {t.tournamentsPage.olympiadCols.score}
                          </dt>
                          <dd className="tabular-nums-mono font-bold text-foreground">
                            {row.score !== null ? row.score : "—"}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  );
                })}
              </div>
            </ScrollReveal>
          ) : (
            <ScrollReveal
              variant="panel"
              delayMs={100}
              className="flex flex-col gap-4"
            >
              {!tournament.isRated ? (
                <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
                  <Info
                    className="mt-0.5 size-4 shrink-0 text-subtle-foreground"
                    aria-hidden="true"
                  />
                  <span>{t.tournamentsPage.unratedRewardNotice}</span>
                </div>
              ) : null}

              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh>
                        {t.tournamentsPage.olympiadCols.place}
                      </DataTh>
                      <DataTh align="right">
                        {t.tournamentsPage.olympiadCols.rewardM}
                      </DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {rewardDistributionRows.map((item) => (
                      <tr key={item.place} className="bsl-row-interactive hover-lift-row">
                        <DataTd>
                          <div className="flex items-center gap-3">
                            <RankBadge
                              rank={item.place}
                              highlightLeader={item.place <= 3}
                              suffix={item.place === 5 ? "+" : undefined}
                            />
                            <span
                              className={
                                item.place <= 3
                                  ? "font-semibold text-foreground"
                                  : "text-muted-foreground"
                              }
                            >
                              {item.label}
                            </span>
                          </div>
                        </DataTd>
                        <DataTd align="right">
                          <DeltaBadge delta={item.points} />
                        </DataTd>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataTableWrap>

              <p className="text-xs text-subtle-foreground">
                {t.tournamentsPage.rewardPolicyFootnote}
              </p>
            </ScrollReveal>
          )}
        </section>
      ) : null}

      {/* Group Standings */}
      {groups.length > 0 ? (
        <section
          id="standings"
          className="mt-10 flex scroll-mt-24 flex-col gap-6 sm:mt-12 sm:gap-8"
        >
          <ScrollReveal variant="heading">
            <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
              {t.tournamentsPage.standings}
            </h2>
          </ScrollReveal>
          <div className="flex flex-col gap-10">
            {groups.map((group) => (
              <ScrollReveal key={group.id} variant="panel" delayMs={120}>
                <StandingsTable
                  groupName={
                    tournament.format === "LEAGUE"
                      ? t.tournamentsPage.leagueTable
                      : group.name
                  }
                  advancingCount={
                    tournament.format === "LEAGUE" ? 0 : group.advancingCount
                  }
                  rows={group.standings}
                  hasUnresolvedTie={group.hasUnresolvedTie}
                  t={t}
                />
              </ScrollReveal>
            ))}
          </div>
        </section>
      ) : null}

      {/* Knockout Bracket */}
      {hasBracket ? (
        <section
          id="bracket"
          className="mt-12 flex scroll-mt-24 flex-col gap-6 sm:mt-14"
        >
          <ScrollReveal variant="heading">
            <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
              {t.tournamentsPage.bracket}
            </h2>
          </ScrollReveal>
          <ScrollReveal variant="panel" delayMs={120}>
            <KnockoutBracket
              matches={knockoutMatches}
              championTeamName={tournament.championTeamName}
              championBankName={tournament.championBankName}
              t={t}
            />
          </ScrollReveal>
        </section>
      ) : null}

      {/* Schedule & Results (omitted for Non-ELO / Academics when there are no matches) */}
      {showScheduleSection ? (
        <section
          id="schedule"
          className="mt-12 flex scroll-mt-24 flex-col gap-5 sm:mt-14"
        >
          <ScrollReveal
            variant="heading"
            className="flex flex-wrap items-baseline justify-between gap-2"
          >
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {t.tournamentsPage.schedule}
              </h2>
              {matches.length > 0 ? (
                <span className="tabular-nums-mono text-xs font-medium text-subtle-foreground sm:text-sm">
                  {t.tournamentsPage.matchesLabel}: {matches.length}
                </span>
              ) : null}
            </div>
            <span className="text-xs text-subtle-foreground sm:text-sm">
              {t.common.tashkentTime}
            </span>
          </ScrollReveal>

          {matches.length === 0 ? (
            <ScrollReveal variant="copy">
              <p className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-6 text-sm text-muted-foreground">
                {t.common.noData}
              </p>
            </ScrollReveal>
          ) : hasBothMatchGroups ? (
            <div className="flex flex-col gap-6">
              <ScrollReveal
                variant="panel"
                delayMs={120}
                className="flex flex-col gap-2.5"
              >
                <h3 className="text-xs font-bold tracking-[0.02em] text-muted-foreground sm:text-sm">
                  {t.tournamentsPage.liveUpcomingMatches}
                </h3>
                <div className={matchListClass}>
                  {liveUpcomingMatches.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      locale={locale}
                      t={t}
                    />
                  ))}
                </div>
              </ScrollReveal>

              <ScrollReveal
                variant="panel"
                delayMs={140}
                className="flex flex-col gap-2.5"
              >
                <h3 className="text-xs font-bold tracking-[0.02em] text-muted-foreground sm:text-sm">
                  {t.tournamentsPage.finishedMatches}
                </h3>
                <div className={matchListClass}>
                  {finishedMatches.map((match) => (
                    <MatchRow
                      key={match.id}
                      match={match}
                      locale={locale}
                      t={t}
                    />
                  ))}
                </div>
              </ScrollReveal>
            </div>
          ) : (
            <ScrollReveal variant="panel" delayMs={120}>
              <div className={matchListClass}>
                {matches.map((match) => (
                  <MatchRow
                    key={match.id}
                    match={match}
                    locale={locale}
                    t={t}
                  />
                ))}
              </div>
            </ScrollReveal>
          )}
        </section>
      ) : null}

      {/* Participating Teams & Rules */}
      <div className="mt-12 grid grid-cols-1 gap-10 sm:mt-14 lg:grid-cols-12 lg:gap-12">
        <section
          id="teams"
          className="flex scroll-mt-24 flex-col gap-4 lg:col-span-7"
        >
          <ScrollReveal variant="heading">
            <h2 className="font-display text-2xl font-bold text-foreground">
              {t.tournamentsPage.teams} ({approvedEntries.length})
            </h2>
          </ScrollReveal>
          {approvedEntries.length === 0 ? (
            <ScrollReveal variant="copy">
              <p className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-6 text-sm text-muted-foreground">
                {t.common.noData}
              </p>
            </ScrollReveal>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {approvedEntries.map((entry, index) => (
                <ScrollReveal
                  key={entry.id}
                  variant="card"
                  staggerIndex={index % 2}
                  className="h-full"
                >
                  <Link
                    href={`/organizations/${entry.bankSlug}`}
                    className="bsl-card-interactive hover-lift-card group flex h-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3.5"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold text-foreground">
                        {entry.teamName}
                      </span>
                      <span className="truncate text-sm text-subtle-foreground">
                        {entry.bankName}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums-mono text-xs text-muted-foreground">
                        {entry.shortCode}
                      </span>
                      <ArrowUpRight
                        className="size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </div>
                  </Link>
                </ScrollReveal>
              ))}
            </div>
          )}
        </section>

        <section
          id="overview"
          className="flex scroll-mt-24 flex-col gap-4 lg:col-span-5"
        >
          <ScrollReveal variant="heading">
            <h2 className="font-display text-2xl font-bold text-foreground">
              {t.tournamentsPage.overview}
            </h2>
          </ScrollReveal>
          <ScrollReveal variant="panel" delayMs={120}>
            <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5 text-[15px] leading-relaxed text-muted-foreground">
              {(locale === "uz"
                ? tournament.rulesUz || tournament.rulesRu
                : tournament.rulesRu) || t.common.noData}
            </div>
          </ScrollReveal>

          {awards.length > 0 && !isOlympiadOrNonElo ? (
            <ScrollReveal
              variant="panel"
              delayMs={180}
              className="mt-4 flex flex-col gap-2"
            >
              <h3 className="font-display text-lg font-bold text-foreground">
                {t.rankingsPage.title}
              </h3>
              <div className="divide-y divide-border rounded-[var(--radius-md)] border border-border bg-surface px-4">
                {awards.map((a) => (
                  <div
                    key={a.bankId}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <Link
                      href={`/organizations/${a.bankSlug}`}
                      className="truncate font-medium text-foreground hover:text-primary"
                    >
                      {a.placement}. {a.bankName}
                    </Link>
                    <span className="tabular-nums-mono shrink-0 font-bold text-foreground">
                      +{a.pointsAwarded} {t.common.pointsShort}
                    </span>
                  </div>
                ))}
              </div>
            </ScrollReveal>
          ) : null}
        </section>
      </div>
    </div>
  );
}
