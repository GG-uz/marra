import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, RotateCcw, Trophy } from "lucide-react";
import { getServerI18n } from "@/i18n/server";
import { getBankRankings, listSeasons, listSports } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { BankEmblem } from "@/components/league/bank-emblem";
import { RankBadge } from "@/components/league/rank-badge";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { Tooltip } from "@/components/ui/tooltip";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Рейтинг банков",
};

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; sport?: string }>;
}) {
  const [{ locale, t }, sp] = await Promise.all([
    getServerI18n(),
    searchParams,
  ]);

  const [{ rankings, history }, seasons, sports] = await Promise.all([
    getBankRankings({
      seasonSlug: sp.season,
      sportSlug: sp.sport,
    }),
    listSeasons(),
    listSports(),
  ]);

  const activeSeasonSlug = sp.season && sp.season !== "all" ? sp.season : null;
  const activeSportSlug = sp.sport && sp.sport !== "all" ? sp.sport : null;
  const hasActiveFilters = Boolean(activeSeasonSlug || activeSportSlug);

  const activeSeasonObj = activeSeasonSlug
    ? seasons.find((s) => s.slug === activeSeasonSlug)
    : null;
  const activeSportObj = activeSportSlug
    ? sports.find((s) => s.slug === activeSportSlug)
    : null;

  const activeSeasonLabel = activeSeasonObj?.name ?? t.common.all;
  const activeSportLabel = activeSportObj
    ? locale === "uz"
      ? activeSportObj.nameUz
      : activeSportObj.nameRu
    : t.common.all;

  const leader = rankings[0] ?? null;
  // Adaptive Top-3 Leader Strip: only shown when >= 2 real ranked banks exist; never fabricates placeholders
  const topLeaders = rankings.length >= 2 ? rankings.slice(0, 3) : [];

  return (
    <div className="bsl-container py-10 sm:py-12">
      {/* Header & Filter Controls */}
      <div className="flex flex-col gap-5 border-b border-border pb-7">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex flex-col gap-2.5">
            <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
              {t.rankingsPage.title}
            </h1>
            <p className="max-w-[66ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
              {t.rankingsPage.subtitle}
            </p>
          </div>

          <form
            method="GET"
            action="/rankings"
            className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] xl:w-auto xl:min-w-[460px]"
          >
            <Select
              name="season"
              defaultValue={sp.season ?? "all"}
              aria-label={t.rankingsPage.seasonSelect}
            >
              <option value="all">
                {t.rankingsPage.seasonSelect}: {t.common.all}
              </option>
              {seasons.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>

            <Select
              name="sport"
              defaultValue={sp.sport ?? "all"}
              aria-label={t.rankingsPage.sportSelect}
            >
              <option value="all">
                {t.rankingsPage.sportSelect}: {t.common.all}
              </option>
              {sports.map((s) => (
                <option key={s.id} value={s.slug}>
                  {locale === "uz" ? s.nameUz : s.nameRu}
                </option>
              ))}
            </Select>

            <Button type="submit" variant="secondary">
              {t.common.filter}
            </Button>
          </form>
        </div>

        {/* Active Scope Summary Bar */}
        <div
          data-testid="rankings-scope-bar"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-2.5 text-xs sm:text-sm"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span>
              <strong className="font-semibold text-foreground">
                {t.rankingsPage.scopeSeason}:
              </strong>{" "}
              {activeSeasonLabel}
            </span>
            <span
              className="hidden text-border-strong sm:inline"
              aria-hidden="true"
            >
              |
            </span>
            <span>
              <strong className="font-semibold text-foreground">
                {t.rankingsPage.scopeSport}:
              </strong>{" "}
              {activeSportLabel}
            </span>
            <span
              className="hidden text-border-strong sm:inline"
              aria-hidden="true"
            >
              |
            </span>
            <span className="hidden sm:inline">
              <strong className="font-semibold text-foreground">
                {t.rankingsPage.scopeCount}:
              </strong>{" "}
              <span className="tabular-nums-mono font-semibold text-foreground">
                {rankings.length}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {leader ? (
              <div className="hidden items-center gap-2 text-muted-foreground lg:inline-flex">
                <Trophy
                  className="size-3.5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span>
                  {t.rankingsPage.scopeLeader}:{" "}
                  <strong className="font-semibold text-foreground">
                    {leader.bankName}
                  </strong>
                </span>
                <span className="tabular-nums-mono rounded-[var(--radius-sm)] border border-primary/45 bg-[var(--color-accent-subtle)] px-2 py-0.5 text-xs font-extrabold text-foreground">
                  {leader.totalPoints} {t.common.pointsShort}
                </span>
              </div>
            ) : null}

            {hasActiveFilters ? (
              <Link
                href="/rankings"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>{t.common.resetFilters}</span>
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      {/* Main Content + Methodology Sidebar */}
      <div className="mt-8 grid grid-cols-1 gap-10 lg:mt-10 lg:grid-cols-12 lg:gap-10">
        <section className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          {rankings.length === 0 ? (
            <EmptyState
              message={t.rankingsPage.empty}
              actionHref={hasActiveFilters ? "/rankings" : undefined}
              actionLabel={hasActiveFilters ? t.common.resetFilters : undefined}
            />
          ) : (
            <>
              {/* Restrained Adaptive Top-3 Leader Strip (Desktop & Tablet only, >= 2 real banks) */}
              {topLeaders.length >= 2 ? (
                <div
                  data-testid="rankings-leader-strip"
                  className={`hidden gap-3 sm:grid ${
                    topLeaders.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"
                  }`}
                >
                  {topLeaders.map((row, idx) => {
                    const isFirst = idx === 0;
                    const placeLabel =
                      t.rankingsPage.podiumPlaces[idx] ?? `#${row.rank}`;

                    return (
                      <ScrollReveal
                        key={row.bankId}
                        variant="card"
                        staggerIndex={idx}
                        className="h-full"
                      >
                        <Link
                          href={`/banks/${row.bankSlug}`}
                          className={`bsl-card-interactive group flex h-full min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 lg:p-4 ${
                            isFirst
                              ? "border-primary/50 border-t-[3px] border-t-primary"
                              : "border-border"
                          }`}
                        >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                              isFirst
                                ? "text-foreground"
                                : "text-subtle-foreground"
                            }`}
                          >
                            {isFirst ? (
                              <Trophy
                                className="size-3.5 shrink-0 text-primary"
                                aria-hidden="true"
                              />
                            ) : null}
                            <span className="truncate">{placeLabel}</span>
                          </span>
                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </div>

                        <div className="flex min-w-0 items-center gap-2.5">
                          <BankEmblem
                            name={row.bankName}
                            shortName={row.shortName}
                            logoUrl={row.logoUrl}
                            size="sm"
                          />
                          <span className="line-clamp-2 font-display text-sm font-bold leading-snug text-foreground lg:text-[15px]">
                            {row.bankName}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t border-border pt-2.5">
                          <span className="tabular-nums-mono whitespace-nowrap text-lg font-extrabold text-foreground lg:text-xl">
                            {row.totalPoints}{" "}
                            <span className="text-xs font-semibold text-subtle-foreground">
                              {t.common.pointsShort}
                            </span>
                          </span>
                          <span className="tabular-nums-mono whitespace-nowrap text-xs text-muted-foreground">
                            {row.championships} {t.rankingsPage.titlesShort} ·{" "}
                            {row.podiums} {t.rankingsPage.podiumsShort}
                          </span>
                        </div>
                      </Link>
                      </ScrollReveal>
                    );
                  })}
                </div>
              ) : null}

              {/* Desktop & Tablet (>= sm): Modern Analytical Rankings Table */}
              <ScrollReveal variant="panel" delayMs={120} className="hidden sm:block">
                <DataTableWrap>
                  <DataTable>
                    <thead>
                      <tr>
                        <DataTh className="w-14">{t.rankingsPage.cols.rank}</DataTh>
                        <DataTh>{t.rankingsPage.cols.bank}</DataTh>
                        <DataTh align="right">
                          {t.rankingsPage.cols.tournaments}
                        </DataTh>
                        <DataTh align="right">
                          {t.rankingsPage.cols.titles}
                        </DataTh>
                        <DataTh align="right">
                          {t.rankingsPage.cols.podiums}
                        </DataTh>
                        <DataTh align="right" className="text-foreground">
                          <span className="inline-flex items-center justify-end gap-1">
                            <span>{t.rankingsPage.cols.points}</span>
                            <Tooltip
                              content={t.tooltips.rankingPoints}
                              label={t.rankingsPage.cols.points}
                              align="right"
                              side="bottom"
                            />
                          </span>
                        </DataTh>
                      </tr>
                    </thead>
                    <tbody>
                      {rankings.map((row) => {
                        const isLeader = row.rank === 1;
                        return (
                          <tr
                            key={row.bankId}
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
                                href={`/banks/${row.bankSlug}`}
                                className="group inline-flex items-center gap-3 hover:text-primary"
                              >
                                <BankEmblem
                                  name={row.bankName}
                                  shortName={row.shortName}
                                  logoUrl={row.logoUrl}
                                  size="sm"
                                />
                                <span
                                  className={`text-[15px] text-foreground transition-colors group-hover:text-primary ${
                                    isLeader ? "font-bold" : "font-semibold"
                                  }`}
                                >
                                  {row.bankName}
                                </span>
                                <ArrowUpRight
                                  className="size-3.5 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                                  aria-hidden="true"
                                />
                              </Link>
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono text-sm text-muted-foreground"
                            >
                              {row.tournamentsPlayed}
                            </DataTd>
                            <DataTd
                              align="right"
                              className={`tabular-nums-mono text-sm ${
                                row.championships > 0
                                  ? "font-bold text-foreground"
                                  : "text-subtle-foreground"
                              }`}
                            >
                              {row.championships}
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono text-sm text-muted-foreground"
                            >
                              {row.podiums}
                            </DataTd>
                            <DataTd
                              align="right"
                              className="tabular-nums-mono whitespace-nowrap"
                            >
                              <span
                                className={`text-base font-extrabold text-foreground ${
                                  isLeader
                                    ? "rounded-[var(--radius-sm)] border border-primary/45 bg-[var(--color-accent-subtle)] px-2 py-0.5"
                                    : ""
                                }`}
                              >
                                {row.totalPoints}
                              </span>
                            </DataTd>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </DataTableWrap>
              </ScrollReveal>

              {/* Mobile (< sm): Compact Zero-Overflow Ranking Cards */}
              <div
                data-testid="rankings-mobile-cards"
                className="flex flex-col gap-2.5 sm:hidden"
              >
                {rankings.map((row, idx) => {
                  const isLeader = row.rank === 1;
                  return (
                    <ScrollReveal
                      key={row.bankId}
                      variant="card"
                      staggerIndex={idx % 3}
                    >
                      <Link
                        href={`/banks/${row.bankSlug}`}
                        className={`bsl-card-interactive group flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                          isLeader
                            ? "border-primary/50 border-l-[3px] border-l-primary"
                            : "border-border border-l-[3px] border-l-border-strong"
                        }`}
                      >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <RankBadge rank={row.rank} />
                          <BankEmblem
                            name={row.bankName}
                            shortName={row.shortName}
                            logoUrl={row.logoUrl}
                            size="sm"
                          />
                          <div className="flex min-w-0 flex-col gap-0.5">
                            {isLeader ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                                <Trophy className="size-3" aria-hidden="true" />
                                {t.rankingsPage.leaderLabel}
                              </span>
                            ) : null}
                            <span className="font-display text-[15px] font-bold leading-snug text-foreground">
                              {row.bankName}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="tabular-nums-mono text-xl font-extrabold leading-none text-foreground">
                            {row.totalPoints}
                          </div>
                          <div className="mt-1 text-[11px] text-subtle-foreground">
                            {t.common.pointsShort}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-[repeat(3,minmax(0,1fr))_auto] items-center gap-2 border-t border-border pt-2.5">
                        <div className="flex flex-col">
                          <span className="text-[11px] text-subtle-foreground">
                            {t.rankingsPage.cols.tournaments}
                          </span>
                          <span className="tabular-nums-mono text-sm font-bold text-foreground">
                            {row.tournamentsPlayed}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[11px] text-subtle-foreground">
                            {t.rankingsPage.cols.titles}
                          </span>
                          <span
                            className={`tabular-nums-mono text-sm font-bold ${
                              row.championships > 0
                                ? "text-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            {row.championships}
                          </span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[11px] text-subtle-foreground">
                            {t.rankingsPage.cols.podiums}
                          </span>
                          <span className="tabular-nums-mono text-sm font-bold text-muted-foreground">
                            {row.podiums}
                          </span>
                        </div>
                        <ChevronRight
                          className="size-4 text-subtle-foreground transition-colors group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                    </ScrollReveal>
                  );
                })}
              </div>
            </>
          )}

          {/* Award History: Hybrid Table (>= sm) + Cards (< sm) */}
          {history.length > 0 ? (
            <div className="mt-4 flex flex-col gap-4">
              <ScrollReveal variant="heading">
                <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
                  {t.rankingsPage.historyTitle}
                </h2>
              </ScrollReveal>

              {/* Desktop & Tablet Award History Table */}
              <ScrollReveal variant="panel" delayMs={140} className="hidden sm:block">
                <DataTableWrap>
                  <DataTable>
                    <thead>
                      <tr>
                        <DataTh>{t.rankingsPage.cols.bank}</DataTh>
                        <DataTh>{t.rankingsPage.tournamentCol}</DataTh>
                        <DataTh align="right">
                          {t.rankingsPage.placementCol}
                        </DataTh>
                        <DataTh align="right" className="text-foreground">
                          {t.rankingsPage.cols.points}
                        </DataTh>
                        <DataTh align="right">{t.rankingsPage.awardDate}</DataTh>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((item) => (
                        <tr key={item.id} className="bsl-row-interactive">
                          <DataTd>
                            <Link
                              href={`/banks/${item.bankSlug}`}
                              className="text-sm font-semibold text-foreground hover:text-primary"
                            >
                              {item.bankName}
                            </Link>
                          </DataTd>
                          <DataTd>
                            <Link
                              href={`/tournaments/${item.tournamentId}`}
                              className="group inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                            >
                              <span>{item.tournamentName}</span>
                              <ArrowUpRight
                                className="size-3.5 shrink-0 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                                aria-hidden="true"
                              />
                            </Link>
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono text-sm text-muted-foreground"
                          >
                            #{item.placement}
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono text-sm font-bold text-foreground"
                          >
                            +{item.pointsAwarded}
                          </DataTd>
                          <DataTd
                            align="right"
                            className="tabular-nums-mono whitespace-nowrap text-xs text-subtle-foreground"
                          >
                            {formatTashkentDate(item.awardedAt, locale)}
                          </DataTd>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </DataTableWrap>
              </ScrollReveal>

              {/* Mobile Award History Cards */}
              <div className="flex flex-col gap-2 sm:hidden">
                {history.map((item, idx) => (
                  <ScrollReveal
                    key={item.id}
                    variant="card"
                    staggerIndex={idx % 3}
                  >
                    <Link
                      href={`/tournaments/${item.tournamentId}`}
                      className="bsl-card-interactive group flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-surface px-3.5 py-3"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-semibold text-foreground">
                          {item.bankName}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {item.tournamentName}
                        </span>
                        <span className="tabular-nums-mono text-[11px] text-subtle-foreground">
                          #{item.placement} ·{" "}
                          {formatTashkentDate(item.awardedAt, locale)}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="tabular-nums-mono text-sm font-extrabold text-foreground">
                          +{item.pointsAwarded}
                        </span>
                        <ChevronRight
                          className="size-4 text-subtle-foreground group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                    </Link>
                  </ScrollReveal>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <ScrollReveal
          as="aside"
          variant="panel"
          delayMs={180}
          className="flex flex-col gap-5 lg:col-span-4"
        >
          <div className="rounded-[var(--radius-md)] border border-border bg-surface p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-foreground sm:text-xl">
              {t.rankingsPage.methodologyTitle}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
              {t.rankingsPage.methodologyNote}
            </p>
            <dl className="mt-5 divide-y divide-border border-t border-border">
              {t.rankingsPage.pilotScale.map((row, idx) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd
                    className={`tabular-nums-mono whitespace-nowrap font-bold ${
                      idx === 0 ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {row.points}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}
