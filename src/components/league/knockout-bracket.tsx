import Link from "next/link";
import { displayRoundName } from "@/lib/format";
import { ArrowUpRight, Trophy } from "lucide-react";
import type { Dictionary } from "@/i18n/ru";
import type { MatchStage, MatchSummary } from "@/types/domain";
import { MatchStatusBadge } from "@/components/league/status-badges";

const STAGE_ORDER: MatchStage[] = [
  "PLAY_IN",
  "ROUND_OF_64",
  "ROUND_OF_32",
  "ROUND_OF_16",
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
    return <p className="text-muted-foreground">{t.common.noData}</p>;
  }

  return (
    <div className="flex flex-col gap-6">
      {championTeamName ? (
        <div className="flex flex-wrap items-center gap-4 rounded-[var(--radius-md)] border border-primary/50 border-l-[3px] border-l-primary bg-surface px-5 py-4">
          <Trophy className="size-6 shrink-0 text-primary" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-muted-foreground">
              {t.tournamentsPage.champion}
            </span>
            <span className="font-display text-xl font-bold text-foreground sm:text-2xl">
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
                const homeName =
                  m.homeTeamName ?? m.homePlaceholder ?? t.common.tba;
                const awayName =
                  m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba;
                const isLive = m.status === "LIVE";
                const isFinished = m.status === "FINISHED";
                const hasPen =
                  m.homePenalties !== null && m.awayPenalties !== null;
                const homeWon =
                  isFinished &&
                  Boolean(m.winnerTeamId) &&
                  m.winnerTeamId === m.homeTeamId;
                const awayWon =
                  isFinished &&
                  Boolean(m.winnerTeamId) &&
                  m.winnerTeamId === m.awayTeamId;

                return (
                  <Link
                    key={m.id}
                    href={`/matches/${m.id}`}
                    className={`bsl-card-interactive hover-lift-card group flex cursor-pointer flex-col gap-2.5 rounded-[var(--radius-md)] border bg-surface p-4 ${
                      isLive
                        ? "border-primary/65 border-l-[3px] border-l-primary"
                        : col.stage === "FINAL"
                          ? "border-primary/45"
                          : "border-border"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-subtle-foreground">
                        {displayRoundName(m.roundName, t.common)}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <MatchStatusBadge status={m.status} t={t} />
                        <ArrowUpRight
                          className="size-3.5 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[15px] ${
                            homeWon
                              ? "font-bold text-foreground"
                              : isFinished && awayWon
                                ? "font-normal text-subtle-foreground"
                                : "font-medium text-foreground"
                          }`}
                        >
                          {homeName}
                        </span>
                        <span
                          className={`tabular-nums-mono shrink-0 font-bold ${
                            homeWon || isLive
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {m.homeScore ?? "–"}
                          {hasPen ? (
                            <span className="ml-1 text-xs font-medium text-subtle-foreground">
                              ({m.homePenalties})
                            </span>
                          ) : null}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`truncate text-[15px] ${
                            awayWon
                              ? "font-bold text-foreground"
                              : isFinished && homeWon
                                ? "font-normal text-subtle-foreground"
                                : "font-medium text-foreground"
                          }`}
                        >
                          {awayName}
                        </span>
                        <span
                          className={`tabular-nums-mono shrink-0 font-bold ${
                            awayWon || isLive
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }`}
                        >
                          {m.awayScore ?? "–"}
                          {hasPen ? (
                            <span className="ml-1 text-xs font-medium text-subtle-foreground">
                              ({m.awayPenalties})
                            </span>
                          ) : null}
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
