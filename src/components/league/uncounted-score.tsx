import type { Dictionary } from "@/i18n/ru";
import { SPORTS_MIN_RATED_EVENTS } from "@/lib/domain/overall-ranking-engine";
import { cn } from "@/lib/utils";

/**
 * Stands where "0 M" would be for an organization that has not played enough
 * rated matches yet: a zero next to "+175 M" reads as a mistake, progress does not.
 */
export function UncountedScore({
  matchesPlayed,
  t,
  className,
}: {
  matchesPlayed: number;
  t: Dictionary;
  className?: string;
}) {
  return (
    <span className={cn("text-sm font-semibold text-muted-foreground", className)}>
      {t.marra.inactiveHints.matchesProgress
        .replace("{n}", String(matchesPlayed))
        .replace("{total}", String(SPORTS_MIN_RATED_EVENTS))}
    </span>
  );
}
