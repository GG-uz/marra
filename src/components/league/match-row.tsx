import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { MatchSummary } from "@/types/domain";
import { formatTashkentDateTime, displayRoundName } from "@/lib/format";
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
  const isLive = match.status === "LIVE";
  const isFinished = match.status === "FINISHED";
  const hasScore = match.homeScore !== null && match.awayScore !== null;
  const hasPenalties =
    match.homePenalties !== null && match.awayPenalties !== null;

  const homeWon =
    isFinished &&
    Boolean(match.winnerTeamId) &&
    match.winnerTeamId === match.homeTeamId;
  const awayWon =
    isFinished &&
    Boolean(match.winnerTeamId) &&
    match.winnerTeamId === match.awayTeamId;
  const isDrawFinished = isFinished && !homeWon && !awayWon;

  const homeNameTone =
    homeWon || isLive || !isFinished || isDrawFinished
      ? homeWon
        ? "font-bold text-foreground"
        : "font-semibold text-foreground"
      : "font-normal text-subtle-foreground";

  const awayNameTone =
    awayWon || isLive || !isFinished || isDrawFinished
      ? awayWon
        ? "font-bold text-foreground"
        : "font-semibold text-foreground"
      : "font-normal text-subtle-foreground";

  const scorePillTone = isLive
    ? "border-primary/70 bg-[var(--color-accent-subtle)] text-foreground"
    : isFinished
      ? "border-border-strong bg-surface-raised text-foreground group-hover:border-primary/50"
      : "border-border bg-surface text-subtle-foreground group-hover:border-border-strong";

  // "To be announced" only makes sense before kick-off.
  const isUpcoming =
    match.status === "SCHEDULED" || match.status === "POSTPONED";
  const contextMeta = showTournament
    ? match.tournamentName
    : (match.venueName ?? (isUpcoming ? t.common.tba : null));

  return (
    <Link
      href={`/matches/${match.id}`}
      className="group block cursor-pointer focus-visible:outline-none"
    >
      {/* Desktop & Tablet (>= sm): Broadcast Data Row */}
      <div
        className={`bsl-row-interactive hover-lift-row hidden border-b border-border border-l-[3px] px-3.5 py-3.5 sm:grid sm:items-center sm:gap-3 ${
          showTournament
            ? "sm:grid-cols-[122px_minmax(0,1fr)_142px_18px]"
            : "sm:grid-cols-[136px_minmax(0,1fr)_154px_20px] lg:grid-cols-[164px_minmax(0,1fr)_206px_22px] lg:gap-4"
        } ${
          isLive
            ? "border-l-primary bg-primary/[0.06]"
            : "border-l-transparent"
        }`}
      >
        <div className="flex min-w-0 flex-col items-start gap-1">
          <MatchStatusBadge status={match.status} t={t} />
          <span className="max-w-full truncate text-xs text-subtle-foreground">
            {displayRoundName(match.roundName, t.common)}
          </span>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 lg:gap-3.5">
          <span
            className={`truncate text-right text-sm lg:text-[15px] ${homeNameTone}`}
          >
            {homeLabel}
          </span>

          <div className="flex flex-col items-center">
            <span
              className={`tabular-nums-mono inline-flex min-w-[68px] items-center justify-center rounded-[var(--radius-sm)] border px-2.5 py-1 text-sm font-extrabold transition-colors duration-[230ms] lg:min-w-[78px] lg:text-[15px] ${scorePillTone}`}
            >
              {hasScore ? `${match.homeScore} : ${match.awayScore}` : "—"}
            </span>
            {hasPenalties ? (
              <span className="tabular-nums-mono mt-0.5 text-[11px] text-muted-foreground">
                {t.tournamentsPage.penShort} {match.homePenalties}:
                {match.awayPenalties}
              </span>
            ) : null}
          </div>

          <span
            className={`truncate text-left text-sm lg:text-[15px] ${awayNameTone}`}
          >
            {awayLabel}
          </span>
        </div>

        <div className="flex min-w-0 flex-col items-end gap-0.5 text-right text-xs text-subtle-foreground">
          <span className="tabular-nums-mono whitespace-nowrap text-muted-foreground">
            {formatTashkentDateTime(match.scheduledAt, locale)}
          </span>
          {contextMeta ? (
            <span className="max-w-full truncate">{contextMeta}</span>
          ) : null}
        </div>

        <span className="inline-flex justify-end text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary">
          <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
        </span>
      </div>

      {/* Mobile (< sm): Stacked 2-Row Card (zero team-name truncation on 390px) */}
      <div
        className={`bsl-card-interactive hover-lift-card flex flex-col gap-2.5 rounded-[var(--radius-md)] border bg-surface p-3.5 sm:hidden ${
          isLive
            ? "border-primary/55 border-l-[3px] border-l-primary"
            : isFinished
              ? "border-border border-l-[3px] border-l-border-strong"
              : "border-border"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <MatchStatusBadge status={match.status} t={t} />
            <span className="truncate text-xs text-subtle-foreground">
              {displayRoundName(match.roundName, t.common)}
            </span>
          </div>
          <ChevronRight
            className="size-4 shrink-0 text-subtle-foreground transition-colors duration-[230ms] group-hover:text-primary"
            aria-hidden="true"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className={`text-[15px] leading-snug ${homeNameTone}`}>
              {homeLabel}
            </span>
            <span
              className={`tabular-nums-mono shrink-0 text-right text-base ${
                homeWon || isLive
                  ? "font-extrabold text-foreground"
                  : isFinished
                    ? "font-semibold text-muted-foreground"
                    : "font-semibold text-subtle-foreground"
              }`}
            >
              {hasScore ? match.homeScore : "–"}
              {hasPenalties ? (
                <span className="ml-1 text-xs font-medium text-subtle-foreground">
                  ({match.homePenalties})
                </span>
              ) : null}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <span className={`text-[15px] leading-snug ${awayNameTone}`}>
              {awayLabel}
            </span>
            <span
              className={`tabular-nums-mono shrink-0 text-right text-base ${
                awayWon || isLive
                  ? "font-extrabold text-foreground"
                  : isFinished
                    ? "font-semibold text-muted-foreground"
                    : "font-semibold text-subtle-foreground"
              }`}
            >
              {hasScore ? match.awayScore : "–"}
              {hasPenalties ? (
                <span className="ml-1 text-xs font-medium text-subtle-foreground">
                  ({match.awayPenalties})
                </span>
              ) : null}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs text-subtle-foreground">
          <span className="tabular-nums-mono shrink-0">
            {formatTashkentDateTime(match.scheduledAt, locale)}
          </span>
          {contextMeta ? <span className="truncate">{contextMeta}</span> : null}
        </div>
      </div>
    </Link>
  );
}
