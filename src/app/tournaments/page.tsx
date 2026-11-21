import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { listSeasons, listSports, listTournaments } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TournamentStatusBadge } from "@/components/league/status-badges";
import type { TournamentStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Турниры",
};

const ALL_STATUSES: TournamentStatus[] = [
  "UPCOMING",
  "REGISTRATION_OPEN",
  "REGISTRATION_CLOSED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
];

export default async function TournamentsPage({
  searchParams,
}: {
  searchParams: Promise<{ sport?: string; status?: string; season?: string }>;
}) {
  const [{ locale, t }, sp] = await Promise.all([
    getServerI18n(),
    searchParams,
  ]);

  const [tournaments, seasons, sports] = await Promise.all([
    listTournaments({
      sportSlug: sp.sport,
      status: sp.status,
      seasonSlug: sp.season,
    }),
    listSeasons(),
    listSports(),
  ]);

  return (
    <div className="bsl-container py-12">
      <div className="flex flex-col gap-3 border-b border-border pb-8">
        <h1 className="font-display text-4xl font-extrabold text-foreground sm:text-5xl">
          {t.tournamentsPage.title}
        </h1>
        <p className="max-w-[60ch] text-base text-muted-foreground">
          {t.tournamentsPage.subtitle}
        </p>

        <form
          method="GET"
          action="/tournaments"
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4"
        >
          <Select
            name="sport"
            defaultValue={sp.sport ?? "all"}
            aria-label={t.tournamentsPage.sportFilter}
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
            name="status"
            defaultValue={sp.status ?? "all"}
            aria-label={t.tournamentsPage.statusFilter}
          >
            <option value="all">
              {t.tournamentsPage.statusFilter}: {t.common.all}
            </option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {t.tournamentStatus[st]}
              </option>
            ))}
          </Select>

          <Select
            name="season"
            defaultValue={sp.season ?? "all"}
            aria-label={t.tournamentsPage.seasonFilter}
          >
            <option value="all">
              {t.tournamentsPage.seasonFilter}: {t.common.all}
            </option>
            {seasons.map((sea) => (
              <option key={sea.id} value={sea.slug}>
                {sea.name}
              </option>
            ))}
          </Select>

          <Button type="submit" variant="secondary">
            {t.common.filter}
          </Button>
        </form>
      </div>

      {tournaments.length === 0 ? (
        <EmptyState
          message={t.tournamentsPage.empty}
          actionHref={
            (sp.sport && sp.sport !== "all") ||
            (sp.status && sp.status !== "all") ||
            (sp.season && sp.season !== "all")
              ? "/tournaments"
              : undefined
          }
          actionLabel={
            (sp.sport && sp.sport !== "all") ||
            (sp.status && sp.status !== "all") ||
            (sp.season && sp.season !== "all")
              ? t.common.resetFilters
              : undefined
          }
        />
      ) : (
        <div className="bsl-enter mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
          {tournaments.map((trn) => (
            <Link
              key={trn.id}
              href={`/tournaments/${trn.id}`}
              className="bsl-card-interactive group flex cursor-pointer flex-col justify-between gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6"
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-subtle-foreground">
                    {trn.seasonName} /{" "}
                    {locale === "uz" ? trn.sportNameUz : trn.sportNameRu}
                  </span>
                  <div className="flex items-center gap-2">
                    <TournamentStatusBadge status={trn.status} t={t} />
                    <ArrowUpRight
                      className="size-4 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </div>
                </div>

                <h2 className="font-display text-2xl font-bold text-foreground">
                  {trn.name}
                </h2>
                <p className="text-[15px] text-muted-foreground">
                  {locale === "uz"
                    ? trn.descriptionUz || trn.descriptionRu
                    : trn.descriptionRu}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm sm:grid-cols-3">
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {t.tournamentsPage.formatLabel}
                  </span>
                  <span className="font-medium text-foreground">
                    {t.tournamentFormat[trn.format]}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {t.tournamentsPage.teams}
                  </span>
                  <span className="tabular-nums-mono font-semibold text-foreground">
                    {trn.approvedTeamsCount} / {trn.maxTeams}
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-subtle-foreground">
                    {trn.championTeamName
                      ? t.tournamentsPage.champion
                      : t.tournamentsPage.startDate}
                  </span>
                  <span className="truncate font-medium text-foreground">
                    {trn.championTeamName ??
                      formatTashkentDate(trn.startsAt, locale)}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
