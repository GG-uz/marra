import { GraduationCap, Trophy } from "lucide-react";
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
  category,
  scoringMode,
  tier,
  isRated,
  division,
  t,
  size = "sm",
  className,
}: {
  category: DisciplineCategory;
  scoringMode: ScoringMode;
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
  const iconSize = size === "xs" ? "size-3" : "size-3.5";

  const tierVariant =
    tier === "NATIONAL" ? "warning" : tier === "CITY" ? "info" : "neutral";

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {division ? (
        <Badge variant={division === "OPEN" ? "warning" : "info"} className={pillSize}>
          {t.marra.divisionNames[division]}
        </Badge>
      ) : null}
      <Badge
        variant={category === "ACADEMICS" ? "info" : "neutral"}
        className={pillSize}
      >
        {category === "ACADEMICS" ? (
          <GraduationCap className={cn(iconSize, "shrink-0")} aria-hidden="true" />
        ) : (
          <Trophy className={cn(iconSize, "shrink-0 text-primary")} aria-hidden="true" />
        )}
        <span>{t.marra.categories[category]}</span>
      </Badge>

      <Badge variant="neutral" className={cn(pillSize, "tabular-nums-mono")}>
        {t.marra.scoringModes[scoringMode]}
      </Badge>

      <Badge variant={tierVariant} className={pillSize}>
        {t.marra.tiers[tier]}
      </Badge>

      <Badge variant={isRated ? "success" : "neutral"} className={pillSize}>
        {isRated
          ? t.tournamentsPage.ratedBadge
          : t.tournamentsPage.unratedBadge}
      </Badge>
    </div>
  );
}
