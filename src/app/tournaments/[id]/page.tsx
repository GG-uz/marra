import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, Trophy } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getTournamentDetail } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  MatchStatusBadge,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import { StandingsTable } from "@/components/league/standings-table";
import { KnockoutBracket } from "@/components/league/knockout-bracket";
import { MatchRow } from "@/components/league/match-row";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { Tooltip } from "@/components/ui/tooltip";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Турнир",
};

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
  const detail = await getTournamentDetail(id);
  if (!detail) notFound();

  const { tournament, entries, groups, matches, knockoutMatches, awards } =
    detail;
  const approvedEntries = entries.filter((e) => e.status === "APPROVED");
  const canApplyFromBank =
    user?.role === "BANK_MANAGER" &&
    Boolean(user.bankId) &&
    !tournament.archivedAt &&
    tournament.status === "REGISTRATION_OPEN";

  const hasBracket =
    knockoutMatches.length > 0 || Boolean(tournament.championTeamName);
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

  const quickJumpLinks = [
    ...(groups.length > 0
      ? [{ href: "#standings", label: t.tournamentsPage.standings }]
      : []),
    ...(hasBracket
      ? [{ href: "#bracket", label: t.tournamentsPage.bracket }]
      : []),
    { href: "#schedule", label: t.tournamentsPage.schedule },
    {
      href: "#teams",
      label: `${t.tournamentsPage.teams} (${approvedEntries.length})`,
    },
    { href: "#overview", label: t.tournamentsPage.overview },
  ];

  const matchListClass =
    "flex flex-col gap-2.5 sm:gap-0 sm:overflow-hidden sm:rounded-[var(--radius-md)] sm:border sm:border-border sm:bg-background [&>a:last-child>div:first-child]:sm:border-b-0";

  return (
    <div className="bsl-container py-10 sm:py-12">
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
            {tournament.seasonName}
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

        {tournament.championTeamName || firstGroupLeader || hasLiveMatch ? (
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
            ) : firstGroupLeader && firstGroup ? (
              <span className="inline-flex items-center gap-1.5">
                <Trophy
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>{firstGroup.name}:</span>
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
                {tournament.championTeamName || firstGroupLeader ? (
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
                  groupName={group.name}
                  advancingCount={group.advancingCount}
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

      {/* Schedule & Results */}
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
            <ScrollReveal variant="panel" delayMs={120} className="flex flex-col gap-2.5">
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

            <ScrollReveal variant="panel" delayMs={140} className="flex flex-col gap-2.5">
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
                <MatchRow key={match.id} match={match} locale={locale} t={t} />
              ))}
            </div>
          </ScrollReveal>
        )}
      </section>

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
                    href={`/banks/${entry.bankSlug}`}
                    className="bsl-card-interactive group flex h-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3.5"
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

          {awards.length > 0 ? (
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
                      href={`/banks/${a.bankSlug}`}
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
