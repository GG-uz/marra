import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import type { StandingRow } from "@/types/domain";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import { RankBadge } from "@/components/league/rank-badge";

export function StandingsTable({
  groupName,
  advancingCount,
  rows,
  hasUnresolvedTie,
  t,
}: {
  groupName: string;
  advancingCount: number;
  rows: StandingRow[];
  hasUnresolvedTie: boolean;
  t: Dictionary;
}) {
  const cols = t.tournamentsPage.standingsCols;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl font-bold text-foreground">
          {groupName}
        </h3>
        {advancingCount > 0 ? (
        <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
          <span
            className="h-3 w-[3px] shrink-0 rounded-[1px] bg-primary"
            aria-hidden="true"
          />
          <span>
            {t.tournamentsPage.advancingZoneLabel} (
            {t.tournamentsPage.advancingPrefix}
            {advancingCount}
            {t.tournamentsPage.advancingSuffix})
          </span>
          <Tooltip
            content={t.tooltips.qualificationCriteria}
            label={`${t.tournamentsPage.advancingPrefix}${advancingCount}${t.tournamentsPage.advancingSuffix}`}
            align="right"
          />
        </span>
        ) : null}
      </div>

      {hasUnresolvedTie ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] px-4 py-3 text-sm text-[var(--color-warning)]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t.tournamentsPage.tiebreakAlert}</span>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-6 text-sm text-muted-foreground">
          {t.common.noData}
        </p>
      ) : (
        <>
          {/* Desktop & Tablet (>= sm): Modern Analytical Sports Table */}
          <div className="hidden sm:block">
            <DataTableWrap>
              <DataTable>
                <thead>
                  <tr>
                    <DataTh className="w-12 px-2.5 lg:px-3">{cols.pos}</DataTh>
                    <DataTh className="min-w-[160px] px-2.5 lg:px-3">
                      {cols.team}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.played}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.won}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.drawn}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.lost}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.gf}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      {cols.ga}
                    </DataTh>
                    <DataTh align="right" className="px-2.5 lg:px-3">
                      <span className="inline-flex items-center justify-end gap-1">
                        <span>{cols.gd}</span>
                        <Tooltip
                          content={t.tooltips.goalDifference}
                          label={cols.gd}
                          align="right"
                          side="bottom"
                        />
                      </span>
                    </DataTh>
                    <DataTh
                      align="right"
                      className="px-3 text-foreground lg:px-3.5"
                    >
                      {cols.pts}
                    </DataTh>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, idx) => {
                    const qualifies = idx < advancingCount;
                    const isLeader = idx === 0 && row.points > 0;
                    const gdText =
                      row.goalDifference > 0
                        ? `+${row.goalDifference}`
                        : `${row.goalDifference}`;

                    return (
                      <tr
                        key={row.teamId}
                        className={`bsl-row-interactive hover-lift-row ${
                          isLeader ? "bg-primary/[0.06]" : ""
                        }`}
                      >
                        <DataTd
                          className={`px-2.5 lg:px-3 ${
                            qualifies
                              ? "border-l-[3px] border-l-primary"
                              : "border-l-[3px] border-l-transparent"
                          }`}
                        >
                          <RankBadge
                            rank={row.rank}
                            highlightLeader={row.points > 0}
                            suffix={row.needsOrganizerTiebreak ? "*" : undefined}
                          />
                        </DataTd>
                        <DataTd className="px-2.5 lg:px-3">
                          <div className="flex flex-col gap-0.5">
                            <span
                              className={`text-[15px] leading-snug text-foreground ${
                                isLeader ? "font-bold" : "font-semibold"
                              }`}
                            >
                              {row.teamName}
                            </span>
                            <Link
                              href={`/organizations/${row.bankSlug}`}
                              className="text-xs text-subtle-foreground hover:text-primary"
                            >
                              {row.bankName}
                            </Link>
                          </div>
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-muted-foreground lg:px-3"
                        >
                          {row.played}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-muted-foreground lg:px-3"
                        >
                          {row.won}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-subtle-foreground lg:px-3"
                        >
                          {row.drawn}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-subtle-foreground lg:px-3"
                        >
                          {row.lost}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-subtle-foreground lg:px-3"
                        >
                          {row.goalsFor}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-2.5 text-sm text-subtle-foreground lg:px-3"
                        >
                          {row.goalsAgainst}
                        </DataTd>
                        <DataTd
                          align="right"
                          className={`tabular-nums-mono px-2.5 text-sm lg:px-3 ${
                            row.goalDifference > 0
                              ? "font-semibold text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {gdText}
                        </DataTd>
                        <DataTd
                          align="right"
                          className="tabular-nums-mono px-3 text-base font-extrabold text-foreground lg:px-3.5"
                        >
                          {row.points}
                        </DataTd>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </DataTableWrap>
          </div>

          {/* Mobile (< sm): Full-Stat Zero-Overflow Standings Cards */}
          <div className="flex flex-col gap-2.5 sm:hidden">
            {rows.map((row, idx) => {
              const qualifies = idx < advancingCount;
              const isLeader = idx === 0 && row.points > 0;
              const gdText =
                row.goalDifference > 0
                  ? `+${row.goalDifference}`
                  : `${row.goalDifference}`;

              return (
                <article
                  key={row.teamId}
                  className={`flex flex-col gap-3 rounded-[var(--radius-md)] border bg-surface p-3.5 ${
                    isLeader ? "border-primary/50" : "border-border"
                  } ${
                    qualifies
                      ? "border-l-[3px] border-l-primary"
                      : "border-l-[3px] border-l-border-strong"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <RankBadge
                        rank={row.rank}
                        highlightLeader={row.points > 0}
                        suffix={row.needsOrganizerTiebreak ? "*" : undefined}
                      />
                      <div className="flex min-w-0 flex-col">
                        <span className="font-display text-[15px] font-bold leading-snug text-foreground">
                          {row.teamName}
                        </span>
                        <Link
                          href={`/organizations/${row.bankSlug}`}
                          className="truncate text-xs text-subtle-foreground hover:text-primary"
                        >
                          {row.bankName}
                        </Link>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="tabular-nums-mono text-xl font-extrabold leading-none text-foreground">
                        {row.points}
                      </div>
                      <div className="mt-1 text-[11px] text-subtle-foreground">
                        {t.common.pointsShort}
                      </div>
                    </div>
                  </div>

                  <dl className="grid grid-cols-6 gap-1 border-t border-border pt-2.5 text-center">
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.played}
                      </dt>
                      <dd className="tabular-nums-mono text-xs font-semibold text-foreground">
                        {row.played}
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.won}
                      </dt>
                      <dd className="tabular-nums-mono text-xs font-semibold text-foreground">
                        {row.won}
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.drawn}
                      </dt>
                      <dd className="tabular-nums-mono text-xs text-muted-foreground">
                        {row.drawn}
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.lost}
                      </dt>
                      <dd className="tabular-nums-mono text-xs text-muted-foreground">
                        {row.lost}
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.gf}-{cols.ga}
                      </dt>
                      <dd className="tabular-nums-mono text-xs text-muted-foreground">
                        {row.goalsFor}-{row.goalsAgainst}
                      </dd>
                    </div>
                    <div className="flex flex-col">
                      <dt className="text-[11px] text-subtle-foreground">
                        {cols.gd}
                      </dt>
                      <dd
                        className={`tabular-nums-mono text-xs font-bold ${
                          row.goalDifference > 0
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }`}
                      >
                        {gdText}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
