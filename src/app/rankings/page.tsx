import type { Metadata } from "next";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { getBankRankings, listSeasons, listSports } from "@/lib/db/queries";
import { formatTashkentDate } from "@/lib/format";
import { BankEmblem } from "@/components/league/bank-emblem";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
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

  return (
    <div className="bsl-container py-12">
      <div className="flex flex-col gap-3 border-b border-border pb-8">
        <h1 className="font-display text-4xl font-extrabold text-foreground sm:text-5xl">
          {t.rankingsPage.title}
        </h1>
        <p className="max-w-[66ch] text-base text-muted-foreground">
          {t.rankingsPage.subtitle}
        </p>

        <form
          method="GET"
          action="/rankings"
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:max-w-2xl"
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

      <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-12">
        <section className="flex flex-col gap-5 lg:col-span-8">
          {rankings.length === 0 ? (
            <EmptyState
              message={t.rankingsPage.empty}
              actionHref={
                (sp.season && sp.season !== "all") ||
                (sp.sport && sp.sport !== "all")
                  ? "/rankings"
                  : undefined
              }
              actionLabel={
                (sp.season && sp.season !== "all") ||
                (sp.sport && sp.sport !== "all")
                  ? t.common.resetFilters
                  : undefined
              }
            />
          ) : (
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh className="w-12">{t.rankingsPage.cols.rank}</DataTh>
                    <DataTh>{t.rankingsPage.cols.bank}</DataTh>
                    <DataTh align="right">
                      {t.rankingsPage.cols.tournaments}
                    </DataTh>
                    <DataTh align="right">{t.rankingsPage.cols.titles}</DataTh>
                    <DataTh align="right">{t.rankingsPage.cols.podiums}</DataTh>
                    <DataTh align="right">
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
                  {rankings.map((row) => (
                    <tr
                      key={row.bankId}
                      className="bsl-row-interactive"
                    >
                      <DataTd
                        className={`tabular-nums-mono font-bold ${
                          row.rank === 1
                            ? "border-l-2 border-l-primary text-primary"
                            : "text-foreground"
                        }`}
                      >
                        {row.rank}
                      </DataTd>
                      <DataTd>
                        <Link
                          href={`/banks/${row.bankSlug}`}
                          className="flex items-center gap-3 hover:text-primary"
                        >
                          <BankEmblem
                            name={row.bankName}
                            shortName={row.shortName}
                            logoUrl={row.logoUrl}
                            size="sm"
                          />
                          <span className="font-semibold text-foreground">
                            {row.bankName}
                          </span>
                        </Link>
                      </DataTd>
                      <DataTd align="right" className="tabular-nums-mono">
                        {row.tournamentsPlayed}
                      </DataTd>
                      <DataTd align="right" className="tabular-nums-mono">
                        {row.championships}
                      </DataTd>
                      <DataTd align="right" className="tabular-nums-mono">
                        {row.podiums}
                      </DataTd>
                      <DataTd
                        align="right"
                        className="tabular-nums-mono text-lg font-bold text-foreground"
                      >
                        {row.totalPoints}
                      </DataTd>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataTableWrap>
          )}

          {history.length > 0 ? (
            <div className="mt-8 flex flex-col gap-4">
              <h2 className="font-display text-2xl font-bold text-foreground">
                {t.rankingsPage.historyTitle}
              </h2>
              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh>{t.rankingsPage.cols.bank}</DataTh>
                      <DataTh>{t.rankingsPage.tournamentCol}</DataTh>
                      <DataTh align="right">#</DataTh>
                      <DataTh align="right">{t.rankingsPage.cols.points}</DataTh>
                      <DataTh align="right">{t.rankingsPage.awardDate}</DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => (
                      <tr key={item.id} className="bsl-row-interactive">
                        <DataTd>
                          <Link
                            href={`/banks/${item.bankSlug}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {item.bankName}
                          </Link>
                        </DataTd>
                        <DataTd>
                          <Link
                            href={`/tournaments/${item.tournamentId}`}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            {item.tournamentName}
                          </Link>
                        </DataTd>
                        <DataTd align="right" className="tabular-nums-mono">
                          {item.placement}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono font-bold text-primary"
                        >
                          +{item.pointsAwarded}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono text-sm text-subtle-foreground"
                        >
                          {formatTashkentDate(item.awardedAt, locale)}
                        </DataTd>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataTableWrap>
            </div>
          ) : null}
        </section>

        <aside className="flex flex-col gap-5 lg:col-span-4">
          <div className="rounded-[var(--radius-md)] border border-border bg-surface p-6">
            <h2 className="font-display text-xl font-bold text-foreground">
              {t.rankingsPage.methodologyTitle}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              {t.rankingsPage.methodologyNote}
            </p>
            <dl className="mt-5 divide-y divide-border border-t border-border">
              {t.rankingsPage.pilotScale.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 py-3 text-sm"
                >
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="tabular-nums-mono font-bold text-foreground">
                    {row.points}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
