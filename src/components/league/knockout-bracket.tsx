import Link from "next/link";
import { Trophy } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import type { MatchStage, MatchSummary } from "@/types/domain";
import { MatchStatusBadge } from "@/components/league/status-badges";

const STAGE_ORDER: MatchStage[] = [
  "QUARTERFINAL",
  "SEMIFINAL",
  "FINAL",
  "THIRD_PLACE",
];

export function KnockoutBracket({
  matches,
  championTeamName,
  championBankName,
  t,
}: {
  matches: MatchSummary[];
  championTeamName: string | null;
  championBankName: string | null;
  t: Dictionary;
}) {
  const columns = STAGE_ORDER.map((stage) => ({
    stage,
    label: t.matchStage[stage],
    items: matches.filter((m) => m.stage === stage),
  })).filter((col) => col.items.length > 0);

  if (columns.length === 0) {
    return (
      <p className="text-muted-foreground">{t.common.noData}</p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {championTeamName ? (
        <div className="flex flex-wrap items-center gap-4 rounded-[var(--radius-md)] border border-primary/50 bg-surface px-5 py-4">
          <Trophy className="size-6 shrink-0 text-primary" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-sm text-muted-foreground">
              {t.tournamentsPage.champion}
            </span>
            <span className="font-display text-2xl font-bold text-foreground">
              {championTeamName}
              {championBankName ? ` (${championBankName})` : ""}
            </span>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {columns.map((col) => (
          <div key={col.stage} className="flex flex-col gap-3">
            <h3 className="border-b border-border pb-2 font-display text-lg font-bold text-foreground">
              {col.label}
            </h3>
            <div className="flex flex-col gap-3">
              {col.items.map((m) => {
                const homeName = m.homeTeamName ?? m.homePlaceholder ?? t.common.tba;
                const awayName = m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba;
                const hasPen = m.homePenalties !== null && m.awayPenalties !== null;

                return (
                  <Link
                    key={m.id}
                    href={`/matches/${m.id}`}
                    className={`flex flex-col gap-2 rounded-[var(--radius-md)] border bg-surface p-4 transition-[border-color,background-color] duration-[120ms] hover:border-border-strong hover:bg-surface-raised ${
                      col.stage === "FINAL"
                        ? "border-primary/45"
                        : "border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-subtle-foreground">
                        {m.roundName}
                      </span>
                      <MatchStatusBadge status={m.status} t={t} />
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[15px] ${
                            m.winnerTeamId && m.winnerTeamId === m.homeTeamId
                              ? "font-bold text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {homeName}
                        </span>
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {m.homeScore ?? "-"}
                          {hasPen ? ` (${m.homePenalties})` : ""}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[15px] ${
                            m.winnerTeamId && m.winnerTeamId === m.awayTeamId
                              ? "font-bold text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {awayName}
                        </span>
                        <span className="tabular-nums-mono font-bold text-foreground">
                          {m.awayScore ?? "-"}
                          {hasPen ? ` (${m.awayPenalties})` : ""}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
