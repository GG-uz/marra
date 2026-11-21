import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getTournamentDetail } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TournamentStatusBadge } from "@/components/league/status-badges";
import { StandingsTable } from "@/components/league/standings-table";
import { KnockoutBracket } from "@/components/league/knockout-bracket";
import { MatchRow } from "@/components/league/match-row";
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

  return (
    <div className="bsl-container py-12">
      <div className="bsl-enter flex flex-col gap-5 border-b border-border pb-8">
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

        <p className="max-w-[70ch] text-base text-muted-foreground">
          {locale === "uz"
            ? tournament.descriptionUz || tournament.descriptionRu
            : tournament.descriptionRu}
        </p>

        <dl className="mt-2 grid grid-cols-2 gap-6 border-t border-border pt-6 text-sm sm:grid-cols-4">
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

      {/* Group Standings */}
      {groups.length > 0 ? (
        <section className="mt-12 flex flex-col gap-8">
          <h2 className="font-display text-3xl font-bold text-foreground">
            {t.tournamentsPage.standings}
          </h2>
          <div className="flex flex-col gap-10">
            {groups.map((group) => (
              <StandingsTable
                key={group.id}
                groupName={group.name}
                advancingCount={group.advancingCount}
                rows={group.standings}
                hasUnresolvedTie={group.hasUnresolvedTie}
                t={t}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Knockout Bracket */}
      {knockoutMatches.length > 0 || tournament.championTeamName ? (
        <section className="mt-14 flex flex-col gap-6">
          <h2 className="font-display text-3xl font-bold text-foreground">
            {t.tournamentsPage.bracket}
          </h2>
          <KnockoutBracket
            matches={knockoutMatches}
            championTeamName={tournament.championTeamName}
            championBankName={tournament.championBankName}
            t={t}
          />
        </section>
      ) : null}

      {/* Schedule & Results */}
      <section className="mt-14 flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-3xl font-bold text-foreground">
            {t.tournamentsPage.schedule}
          </h2>
          <span className="text-sm text-subtle-foreground">
            {t.common.tashkentTime}
          </span>
        </div>

        {matches.length === 0 ? (
          <p className="text-muted-foreground">{t.common.noData}</p>
        ) : (
          <div className="border-t border-border">
            {matches.map((match) => (
              <MatchRow key={match.id} match={match} locale={locale} t={t} />
            ))}
          </div>
        )}
      </section>

      {/* Participating Teams & Rules */}
      <div className="mt-14 grid grid-cols-1 gap-12 lg:grid-cols-12">
        <section className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.tournamentsPage.teams} ({approvedEntries.length})
          </h2>
          {approvedEntries.length === 0 ? (
            <p className="text-muted-foreground">{t.common.noData}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {approvedEntries.map((entry) => (
                <Link
                  key={entry.id}
                  href={`/banks/${entry.bankSlug}`}
                  className="bsl-card-interactive group flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3.5"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-semibold text-foreground">
                      {entry.teamName}
                    </span>
                    <span className="truncate text-sm text-subtle-foreground">
                      {entry.bankName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums-mono text-xs text-muted-foreground">
                      {entry.shortCode}
                    </span>
                    <ArrowUpRight
                      className="size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-4 lg:col-span-5">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.tournamentsPage.overview}
          </h2>
          <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5 text-[15px] leading-relaxed text-muted-foreground">
            {(locale === "uz"
              ? tournament.rulesUz || tournament.rulesRu
              : tournament.rulesRu) || t.common.noData}
          </div>

          {awards.length > 0 ? (
            <div className="mt-4 flex flex-col gap-2">
              <h3 className="font-display text-lg font-bold text-foreground">
                {t.rankingsPage.title}
              </h3>
              <div className="divide-y divide-border border-y border-border">
                {awards.map((a) => (
                  <div
                    key={a.bankId}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <Link
                      href={`/banks/${a.bankSlug}`}
                      className="font-medium text-foreground hover:text-primary"
                    >
                      {a.placement}. {a.bankName}
                    </Link>
                    <span className="tabular-nums-mono font-bold text-primary">
                      +{a.pointsAwarded} {t.common.pointsShort}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
