import { localizedMetadata } from "@/i18n/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Trophy } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { listSeasons, listSports, listTournaments } from "@/lib/db/queries";
import { NON_ELO_TIER_PRESETS } from "@/lib/domain/non-elo-engine";
import { formatTashkentDate, displaySeasonName } from "@/lib/format";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { FilterForm, LinkPending } from "@/components/ui/nav-pending";
import {
  TournamentMarraBadges,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import type { TournamentStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(
    {
      ru: { title: "Турниры и олимпиады", description: "Турниры MARRA для вузов и компаний Узбекистана: футбол и академические олимпиады, расписание, сетка и результаты." },
      uz: { title: "Turnirlar va olimpiadalar", description: "Özbekiston universitetlari va kompaniyalari uçun MARRA turnirlari: futbol va akademik olimpiadalar, jadval va natijalar." },
    },
    "/tournaments"
  );
}

const VALID_STATUSES = new Set<TournamentStatus>([
  "UPCOMING",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
]);

function buildTournamentsHref(params: {
  status?: string;
  sport?: string;
  season?: string;
}) {
  const qs = new URLSearchParams();
  if (params.sport && params.sport !== "all") qs.set("sport", params.sport);
  if (params.season && params.season !== "all") qs.set("season", params.season);
  if (params.status && params.status !== "all") qs.set("status", params.status);
  const str = qs.toString();
  return str ? `/tournaments?${str}` : "/tournaments";
}

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{ sport?: string; status?: string; season?: string }>;
}) {
  const [{ locale, t }, sp] = await Promise.all([
    getServerI18n(),
    searchParams,
  ]);

  const selectedSport = sp.sport && sp.sport !== "all" ? sp.sport : "all";
  const selectedSeason = sp.season && sp.season !== "all" ? sp.season : "all";
  const selectedStatus: TournamentStatus | "all" =
    sp.status && VALID_STATUSES.has(sp.status as TournamentStatus)
      ? (sp.status as TournamentStatus)
      : "all";

  // Single efficient DB query scoped by sport & season so status tab counts are exact with zero extra round-trips
  const [scopedTournaments, seasons, sports] = await Promise.all([
    listTournaments({
      sportSlug: selectedSport !== "all" ? selectedSport : undefined,
      seasonSlug: selectedSeason !== "all" ? selectedSeason : undefined,
    }),
    listSeasons(),
    listSports(),
  ]);

  const statusCounts = {
    all: scopedTournaments.length,
    ACTIVE: scopedTournaments.filter((x) => x.status === "ACTIVE").length,
    REGISTRATION_OPEN: scopedTournaments.filter(
      (x) => x.status === "REGISTRATION_OPEN"
    ).length,
    COMPLETED: scopedTournaments.filter((x) => x.status === "COMPLETED").length,
  };

  const tournaments =
    selectedStatus !== "all"
      ? scopedTournaments.filter((x) => x.status === selectedStatus)
      : scopedTournaments;

  const hasActiveFilters =
    selectedSport !== "all" ||
    selectedSeason !== "all" ||
    selectedStatus !== "all";
  // Nothing to filter yet: a new visitor gets one clear message, not a row of zeros.
  const showFilters = scopedTournaments.length > 0 || hasActiveFilters;

  const statusTabs: {
    value: "all" | "ACTIVE" | "REGISTRATION_OPEN" | "COMPLETED";
    label: string;
    count: number;
  }[] = [
    {
      value: "all",
      label: t.tournamentsPage.statusTabs.all,
      count: statusCounts.all,
    },
    {
      value: "ACTIVE",
      label: t.tournamentsPage.statusTabs.active,
      count: statusCounts.ACTIVE,
    },
    {
      value: "REGISTRATION_OPEN",
      label: t.tournamentsPage.statusTabs.registrationOpen,
      count: statusCounts.REGISTRATION_OPEN,
    },
    {
      value: "COMPLETED",
      label: t.tournamentsPage.statusTabs.completed,
      count: statusCounts.COMPLETED,
    },
  ];
  // A zero is not news: an empty status is offered only while it is the chosen one.
  const visibleTabs = statusTabs.filter(
    (tab) => tab.value === "all" || tab.count > 0 || tab.value === selectedStatus
  );

  return (
    <div className="bsl-container py-12">
      <div className="flex flex-col gap-3 border-b border-border pb-7">
        <h1 className="font-display text-4xl font-extrabold text-foreground sm:text-5xl">
          {t.tournamentsPage.title}
        </h1>
        <p className="max-w-[64ch] text-base text-muted-foreground">
          {t.tournamentsPage.subtitle}
        </p>

        {/* One-Click Status Tabs + Preserved Sport/Season Filters */}
        {showFilters ? (
        <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <nav
            aria-label={t.tournamentsPage.statusFilter}
            className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-border bg-surface/60 p-1"
          >
            {visibleTabs.map((tab) => {
              const active = selectedStatus === tab.value;
              return (
                <Link
                  key={tab.value}
                  href={buildTournamentsHref({
                    status: tab.value,
                    sport: selectedSport,
                    season: selectedSeason,
                  })}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "inline-flex min-h-11 items-center gap-1.5 sm:min-h-9 rounded-[var(--radius-sm)] border border-border-strong bg-surface-raised px-3 py-1.5 text-sm font-semibold text-foreground transition-colors duration-[200ms]"
                      : "inline-flex min-h-11 items-center gap-1.5 sm:min-h-9 rounded-[var(--radius-sm)] border border-transparent px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors duration-[200ms] hover:bg-surface hover:text-foreground"
                  }
                >
                  <span>{tab.label}</span>
                  <span
                    className={
                      active
                        ? "tabular-nums-mono text-xs text-foreground"
                        : "tabular-nums-mono text-xs text-subtle-foreground"
                    }
                  >
                    {tab.count}
                  </span>
                  <LinkPending />
                </Link>
              );
            })}
          </nav>

          <FilterForm
            action="/tournaments"
            className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
          >
            {selectedStatus !== "all" ? (
              <input type="hidden" name="status" value={selectedStatus} />
            ) : null}

            <Select
              key={`sport-${selectedSport}`}
              name="sport"
              defaultValue={selectedSport}
              aria-label={t.tournamentsPage.sportFilter}
              className="w-full sm:w-auto sm:min-w-[170px]"
            >
              <option value="all">
                {t.tournamentsPage.sportFilter}: {t.common.all}
              </option>
              {sports.map((s) => (
                <option key={s.id} value={s.slug}>
                  {locale === "uz" ? s.nameUz : s.nameRu}
                </option>
              ))}
            </Select>

            <Select
              key={`season-${selectedSeason}`}
              name="season"
              defaultValue={selectedSeason}
              aria-label={t.tournamentsPage.seasonFilter}
              className="w-full sm:w-auto sm:min-w-[160px]"
            >
              <option value="all">
                {t.tournamentsPage.seasonFilter}: {t.common.all}
              </option>
              {seasons.map((sea) => (
                <option key={sea.id} value={sea.slug}>
                  {displaySeasonName(sea.name, locale)}
                </option>
              ))}
            </Select>

            <Button
              type="submit"
              variant="secondary"
              className="col-span-2 sm:col-span-1"
            >
              {t.common.filter}
            </Button>

            {hasActiveFilters ? (
              <Link
                href="/tournaments"
                className="col-span-2 inline-flex min-h-10 items-center justify-center px-2 text-sm font-medium text-subtle-foreground transition-colors duration-[200ms] hover:text-foreground sm:col-span-1"
              >
                {t.common.resetFilters}
                <LinkPending />
              </Link>
            ) : null}
          </FilterForm>
        </div>
        ) : null}
      </div>

      {tournaments.length === 0 ? (
        <EmptyState
          message={hasActiveFilters ? t.tournamentsPage.empty : t.tournamentsPage.emptyNone}
          actionHref={hasActiveFilters ? "/tournaments" : "/rankings"}
          actionLabel={hasActiveFilters ? t.common.resetFilters : t.home.ctaPrimary}
          className="mt-8"
        />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {tournaments.map((trn, index) => {
            const sportLabel =
              locale === "uz" ? trn.sportNameUz : trn.sportNameRu;
            const description =
              locale === "uz"
                ? trn.descriptionUz || trn.descriptionRu
                : trn.descriptionRu;
            const isOlympiadOrNonElo =
              trn.scoringMode === "NON_ELO" ||
              trn.disciplineCategory === "ACADEMICS";
            const showChampion =
              trn.status === "COMPLETED" && Boolean(trn.championTeamName);
            const showTopReward =
              !showChampion && isOlympiadOrNonElo && trn.matchesCount === 0;
            const topRewardPoints = trn.isRated
              ? NON_ELO_TIER_PRESETS[trn.tier].champion
              : 0;
            const actionCue =
              isOlympiadOrNonElo && trn.status === "COMPLETED"
                ? t.tournamentsPage.olympiadCtaCompleted
                : isOlympiadOrNonElo &&
                    (trn.status === "UPCOMING" || trn.status === "ACTIVE")
                  ? t.tournamentsPage.olympiadCtaUpcoming
                  : t.tournamentsPage.ctaByStatus[trn.status];

            return (
              <ScrollReveal
                key={trn.id}
                variant="card"
                staggerIndex={index % 2}
                className="h-full"
              >
                <Link
                  href={`/tournaments/${trn.id}`}
                  className={`bsl-card-interactive hover-lift-card group flex h-full cursor-pointer flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-5 sm:p-6 ${
                    trn.status === "ACTIVE" ? "border-l-2 border-l-primary" : ""
                  }`}
                >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap items-center gap-2 text-xs text-subtle-foreground sm:text-[13px]">
                      <span>{displaySeasonName(trn.seasonName, locale)}</span>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="rounded-[var(--radius-sm)] border border-border bg-background px-2 py-0.5 text-xs text-muted-foreground">
                        {sportLabel}
                      </span>
                    </div>
                    <TournamentStatusBadge status={trn.status} t={t} />
                  </div>

                  <h2 className="font-display text-xl font-bold leading-snug text-foreground sm:text-2xl">
                    {trn.name}
                  </h2>

                  <TournamentMarraBadges
                    category={trn.disciplineCategory}
                    scoringMode={trn.scoringMode}
                    tier={trn.tier}
                    isRated={trn.isRated}
          division={trn.division}
                    t={t}
                    size="xs"
                  />

                  {description ? (
                    <p className="line-clamp-2 text-[15px] leading-[1.55] text-muted-foreground">
                      {description}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-4">
                  {/* Symmetrical 2x2 Metadata Grid (zero orphan cell on 390px mobile) */}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4 text-sm">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-subtle-foreground">
                        {t.tournamentsPage.formatLabel}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {t.tournamentFormat[trn.format]}
                      </dd>
                    </div>

                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-subtle-foreground">
                        {t.tournamentsPage.teams}
                      </dt>
                      <dd className="tabular-nums-mono font-semibold text-foreground">
                        {trn.approvedTeamsCount} / {trn.maxTeams}
                      </dd>
                    </div>

                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-subtle-foreground">
                        {t.tournamentsPage.startDate}
                      </dt>
                      <dd className="tabular-nums-mono font-medium text-foreground">
                        {formatTashkentDate(trn.startsAt, locale)}
                      </dd>
                    </div>

                    <div className="flex min-w-0 flex-col gap-0.5">
                      <dt className="text-xs text-subtle-foreground">
                        {showChampion
                          ? t.tournamentsPage.champion
                          : showTopReward
                            ? t.tournamentsPage.topRewardLabel
                            : t.tournamentsPage.matchesLabel}
                      </dt>
                      <dd className="min-w-0 font-semibold text-foreground">
                        {showChampion ? (
                          <span className="inline-flex max-w-full items-center gap-1.5">
                            <Trophy
                              className="size-3.5 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {trn.championTeamName}
                            </span>
                          </span>
                        ) : showTopReward ? (
                          <span className="tabular-nums-mono text-[var(--color-success)]">
                            {topRewardPoints > 0
                              ? `+${topRewardPoints} M`
                              : "0 M"}
                          </span>
                        ) : (
                          <span className="tabular-nums-mono">
                            {trn.matchesCount}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {/* Contextual Action Footer */}
                  <div className="flex items-center justify-between gap-3 border-t border-border pt-3.5 text-sm">
                    <span className="truncate text-xs text-subtle-foreground">
                      {trn.organizerName ??
                        `${trn.minRosterSize}–${trn.maxRosterSize} ${t.tournamentsPage.playersUnit}`}
                    </span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 font-semibold transition-colors duration-[200ms] ${
                        trn.status === "ACTIVE"
                          ? "text-primary"
                          : "text-foreground group-hover:text-primary"
                      }`}
                    >
                      <span>{actionCue}</span>
                      <ArrowRight
                        className="size-4 shrink-0 transition-transform duration-[200ms] group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </div>
              </Link>
              </ScrollReveal>
            );
          })}
        </div>
      )}
    </div>
  );
}
