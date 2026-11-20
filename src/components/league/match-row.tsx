import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { MatchSummary } from "@/types/domain";
import { formatTashkentDateTime } from "@/lib/format";
import { MatchStatusBadge } from "@/components/league/status-badges";

export function MatchRow({
  match,
  locale,
  t,
  showTournament = false,
}: {
  match: MatchSummary;
  locale: Locale;
  t: Dictionary;
  showTournament?: boolean;
}) {
  const homeLabel =
    match.homeTeamName ?? match.homePlaceholder ?? t.common.tba;
  const awayLabel =
    match.awayTeamName ?? match.awayPlaceholder ?? t.common.tba;
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const hasPenalties =
    match.homePenalties !== null && match.awayPenalties !== null;

  return (
    <Link
      href={`/matches/${match.id}`}
      className="bsl-row-interactive group grid cursor-pointer grid-cols-1 gap-3 border-b border-border py-4 sm:grid-cols-12 sm:items-center sm:px-3"
    >
      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        <MatchStatusBadge status={match.status} t={t} />
        <span className="text-sm text-subtle-foreground">
          {match.roundName}
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:col-span-6">
        <span
          className={`truncate text-right text-[15px] font-medium ${
            match.winnerTeamId && match.winnerTeamId === match.homeTeamId
              ? "text-foreground font-semibold"
              : "text-muted-foreground"
          }`}
        >
          {homeLabel}
        </span>

        <div className="flex flex-col items-center">
          <span className="tabular-nums-mono inline-flex min-w-[74px] items-center justify-center rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 py-1 text-base font-bold text-foreground transition-colors duration-[180ms] group-hover:border-border-strong group-hover:bg-background">
            {hasScore ? `${match.homeScore} : ${match.awayScore}` : "vs"}
          </span>
          {hasPenalties ? (
            <span className="tabular-nums-mono mt-0.5 text-xs text-subtle-foreground">
              ({match.homePenalties}:{match.awayPenalties})
            </span>
          ) : null}
        </div>

        <span
          className={`truncate text-left text-[15px] font-medium ${
            match.winnerTeamId && match.winnerTeamId === match.awayTeamId
              ? "text-foreground font-semibold"
              : "text-muted-foreground"
          }`}
        >
          {awayLabel}
        </span>
      </div>

      <div className="flex flex-row items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-sm text-subtle-foreground sm:col-span-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 sm:text-right">
        <span className="tabular-nums-mono text-muted-foreground">
          {formatTashkentDateTime(match.scheduledAt, locale)}
        </span>
        <span className="truncate">
          {showTournament
            ? match.tournamentName
            : match.venueName ?? t.common.tba}
        </span>
      </div>
    </Link>
  );
}
