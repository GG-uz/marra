import { Badge } from "@/components/ui/badge";
import type { Dictionary } from "@/i18n/ru";
import type {
  EntryStatus,
  MatchStatus,
  TournamentStatus,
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
