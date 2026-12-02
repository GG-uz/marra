import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Dictionary } from "@/i18n/ru";
import type {
  DisciplineCategory,
  EntryStatus,
  MatchStatus,
  ScoringMode,
  TournamentDivision,
  TournamentStatus,
  TournamentTier,
} from "@/types/domain";

export function TournamentStatusBadge({
  status,
  t,
}: {
  status: TournamentStatus;
  t: Dictionary;
}) {
  const variant =
    status === "ACTIVE"
      ? "live"
      : status === "REGISTRATION_OPEN"
        ? "info"
        : status === "COMPLETED"
          ? "success"
          : status === "CANCELLED"
            ? "danger"
            : "neutral";

  return <Badge variant={variant}>{t.tournamentStatus[status]}</Badge>;
}

export function MatchStatusBadge({
  status,
  t,
}: {
  status: MatchStatus;
  t: Dictionary;
}) {
  const variant =
    status === "LIVE"
      ? "live"
      : status === "FINISHED"
        ? "success"
        : status === "POSTPONED"
          ? "warning"
          : status === "CANCELLED"
            ? "danger"
            : "info";

  return (
    <Badge variant={variant} role={status === "LIVE" ? "status" : undefined}>
      {t.matchStatus[status]}
    </Badge>
  );
}

export function EntryStatusBadge({
  status,
  t,
}: {
  status: EntryStatus;
  t: Dictionary;
}) {
  const variant =
    status === "APPROVED"
      ? "success"
      : status === "REJECTED"
        ? "danger"
        : status === "PENDING"
          ? "warning"
          : "neutral";

  return <Badge variant={variant}>{t.entryStatus[status]}</Badge>;
}

export function TournamentMarraBadges({
  tier,
  isRated,
  division,
  t,
  size = "sm",
  className,
}: {
  /** Kept for call-site compatibility; intentionally not rendered (see below). */
  category?: DisciplineCategory;
  scoringMode?: ScoringMode;
  tier: TournamentTier;
  isRated: boolean;
  division?: TournamentDivision;
  t: Dictionary;
  size?: "xs" | "sm";
  className?: string;
}) {
  const pillSize =
    size === "xs"
      ? "px-2 py-0.5 text-[11px] leading-tight"
      : "px-2.5 py-0.5 text-xs leading-tight";

  const tierVariant =
    tier === "NATIONAL" ? "warning" : tier === "CITY" ? "info" : "neutral";

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {division ? (
        <Badge variant={division === "OPEN" ? "warning" : "info"} className={pillSize}>
          {t.marra.divisionNames[division]}
        </Badge>
      ) : null}
      <Badge variant={tierVariant} className={pillSize}>
        {t.marra.tiers[tier]}
      </Badge>

      {/* Minimal on purpose: the sport is shown next to the title, Elo is internal;
          only flag the exception (unrated). */}
      {isRated ? null : (
        <Badge variant="neutral" className={pillSize}>
          {t.tournamentsPage.unratedBadge}
        </Badge>
      )}
    </div>
  );
}
