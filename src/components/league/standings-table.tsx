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
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-xl font-bold text-foreground">
          {groupName}
        </h3>
        <span className="inline-flex items-center gap-1.5 text-sm text-subtle-foreground">
          <span>
            {t.tournamentsPage.advancingPrefix}
            {advancingCount}
            {t.tournamentsPage.advancingSuffix}
          </span>
          <Tooltip
            content={t.tooltips.qualificationCriteria}
            label={`${t.tournamentsPage.advancingPrefix}${advancingCount}${t.tournamentsPage.advancingSuffix}`}
            align="right"
          />
        </span>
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

      <DataTableWrap>
        <DataTable>
          <thead>
            <tr>
              <DataTh className="w-10">{t.tournamentsPage.standingsCols.pos}</DataTh>
              <DataTh className="min-w-[180px]">{t.tournamentsPage.standingsCols.team}</DataTh>
              <DataTh align="right">{t.tournamentsPage.standingsCols.played}</DataTh>
              <DataTh align="right">{t.tournamentsPage.standingsCols.won}</DataTh>
              <DataTh align="right">{t.tournamentsPage.standingsCols.drawn}</DataTh>
              <DataTh align="right">{t.tournamentsPage.standingsCols.lost}</DataTh>
              <DataTh align="right" className="hidden sm:table-cell">
                {t.tournamentsPage.standingsCols.gf}
              </DataTh>
              <DataTh align="right" className="hidden sm:table-cell">
                {t.tournamentsPage.standingsCols.ga}
              </DataTh>
              <DataTh align="right">
                <span className="inline-flex items-center justify-end gap-1">
                  <span>{t.tournamentsPage.standingsCols.gd}</span>
                  <Tooltip
                    content={t.tooltips.goalDifference}
                    label={t.tournamentsPage.standingsCols.gd}
                    align="right"
                    side="bottom"
                  />
                </span>
              </DataTh>
              <DataTh align="right">{t.tournamentsPage.standingsCols.pts}</DataTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const qualifies = idx < advancingCount;
              return (
                <tr
                  key={row.teamId}
                  className="bsl-row-interactive"
                >
                  <DataTd
                    className={`tabular-nums-mono font-medium ${
                      qualifies
                        ? "border-l-2 border-l-primary text-foreground"
                        : "text-subtle-foreground"
                    }`}
                  >
                    {row.rank}
                    {row.needsOrganizerTiebreak ? "*" : ""}
                  </DataTd>
                  <DataTd>
                    <div className="flex flex-col">
                      <span className="font-semibold text-foreground">
                        {row.teamName}
                      </span>
                      <Link
                        href={`/banks/${row.bankSlug}`}
                        className="text-xs text-subtle-foreground hover:text-foreground"
                      >
                        {row.bankName}
                      </Link>
                    </div>
                  </DataTd>
                  <DataTd align="right" className="tabular-nums-mono">
                    {row.played}
                  </DataTd>
                  <DataTd align="right" className="tabular-nums-mono">
                    {row.won}
                  </DataTd>
                  <DataTd align="right" className="tabular-nums-mono">
                    {row.drawn}
                  </DataTd>
                  <DataTd align="right" className="tabular-nums-mono">
                    {row.lost}
                  </DataTd>
                  <DataTd
                    align="right"
                    className="tabular-nums-mono hidden sm:table-cell"
                  >
                    {row.goalsFor}
                  </DataTd>
                  <DataTd
                    align="right"
                    className="tabular-nums-mono hidden sm:table-cell"
                  >
                    {row.goalsAgainst}
                  </DataTd>
                  <DataTd align="right" className="tabular-nums-mono">
                    {row.goalDifference > 0
                      ? `+${row.goalDifference}`
                      : row.goalDifference}
                  </DataTd>
                  <DataTd
                    align="right"
                    className="tabular-nums-mono font-bold text-foreground"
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
  );
}
