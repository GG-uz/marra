"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Calendar,
  ClipboardCheck,
  ExternalLink,
  Layers,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type {
  DisciplineRecord,
  MatchStage,
  MatchSummary,
  PlayerPosition,
  ScoringMode,
  TournamentFormat,
  TournamentStatus,
  TournamentDivision,
  TournamentTier,
} from "@/types/domain";
import type {
  ActiveVerifiedTeamOption,
  GroupWithStandings,
  SeasonRecord,
  StandaloneMatchItem,
  TournamentListItem,
  VenueRecord,
} from "@/lib/db/queries";
import { isSafeHttpsUrl } from "@/lib/validation/schemas";
import {
  AcademicPlacementsPanel,
  buildMatchConfirmFeedback,
  formatTierPreset,
  StandaloneMatchesPanel,
  type MatchConfirmFeedback,
} from "@/components/organizer/marra-organizer-panels";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { formatTashkentDateTimeInput, displayRoundName, displaySeasonName } from "@/lib/format";
import { formatCityName } from "@/lib/constants/cities";
import { MIN_TEAMS_TO_START } from "@/lib/domain/tournament-rules";
import {
  EntryStatusBadge,
  MatchStatusBadge,
  TournamentStatusBadge,
} from "@/components/league/status-badges";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

interface SelectedTournamentPayload {
  tournament: TournamentListItem;
  entries: {
    id: string;
    teamId: string;
    teamName: string;
    bankName: string;
    status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
    rosterCount: number;
  }[];
  groups: GroupWithStandings[];
  matches: MatchSummary[];
  teamPlayers?: Record<
    string,
    {
      id: string;
      fullName: string;
      jerseyNumber: number | null;
      position: string;
      hemisStudentId: string | null;
      hemisCertificateUrl: string | null;
      hemisVerifiedAt: string | null;
    }[]
  >;
}

type OrganizerConfirmAction =
  | { type: "DELETE_DRAFT" }
  | { type: "CANCEL_TOURNAMENT" }
  | { type: "ARCHIVE_TOURNAMENT" }
  | { type: "RESTORE_TOURNAMENT" }
  | { type: "REMOVE_TEAM"; entryId: string; teamName: string }
  | {
      type: "REMOVE_PARTICIPANT";
      entryId: string;
      playerId: string;
      playerName: string;
      teamName: string;
    };

function toLocalDateTimeInput(iso: string | null): string {
  return formatTashkentDateTimeInput(iso);
}

export function OrganizerConsole({
  tournaments,
  selectedDetail,
  seasons,
  venues,
  disciplines = [],
  standaloneMatches = [],
  canScoreChallenges,
  verifiedTeams = [],
  verifiedOrgs = [],
  locale = "ru",
  t,
}: {
  tournaments: TournamentListItem[];
  selectedDetail: SelectedTournamentPayload | null;
  seasons: SeasonRecord[];
  venues: VenueRecord[];
  disciplines?: DisciplineRecord[];
  standaloneMatches?: StandaloneMatchItem[];
  canScoreChallenges: boolean;
  verifiedTeams?: ActiveVerifiedTeamOption[];
  verifiedOrgs?: { id: string; name: string; shortName: string }[];
  locale?: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create tournament state
  const defaultDiscipline =
    disciplines.find((d) => d.slug === "football") ?? disciplines[0] ?? null;
  const [newName, setNewName] = useState("");
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? "");
  const [sportSlug, setSportSlug] = useState(
    defaultDiscipline?.slug ?? "football"
  );
  const [scoringMode, setScoringMode] = useState<ScoringMode>(
    defaultDiscipline?.defaultScoringMode ?? "ELO"
  );
  const [tier, setTier] = useState<TournamentTier>("LOCAL");
  const [isRated, setIsRated] = useState(true);
  const [division, setDivision] = useState<TournamentDivision>("UNIVERSITY");
  const [format, setFormat] = useState<TournamentFormat>("GROUP_AND_KNOCKOUT");
  const [maxTeams, setMaxTeams] = useState("16");
  const [minRoster, setMinRoster] = useState("5");
  const [maxRoster, setMaxRoster] = useState("22");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [endsAtLocal, setEndsAtLocal] = useState("");
  const [rulesRu, setRulesRu] = useState("");
  const [rulesUz, setRulesUz] = useState("");

  // Per-match ELO / anti-farm feedback banners for tournament matches
  const [matchFeedback, setMatchFeedback] = useState<
    Record<string, MatchConfirmFeedback>
  >({});

  // Edit selected tournament state (component is keyed by selectedDetail?.tournament.id)
  const [editName, setEditName] = useState(selectedDetail?.tournament.name ?? "");
  const [editMaxTeams, setEditMaxTeams] = useState(
    String(selectedDetail?.tournament.maxTeams ?? 16)
  );
  const [editMinRoster, setEditMinRoster] = useState(
    String(selectedDetail?.tournament.minRosterSize ?? 5)
  );
  const [editMaxRoster, setEditMaxRoster] = useState(
    String(selectedDetail?.tournament.maxRosterSize ?? 22)
  );
  const [editStartsAt, setEditStartsAt] = useState(
    toLocalDateTimeInput(selectedDetail?.tournament.startsAt ?? null)
  );
  const [editEndsAt, setEditEndsAt] = useState(
    toLocalDateTimeInput(selectedDetail?.tournament.endsAt ?? null)
  );
  const [editDescRu, setEditDescRu] = useState(
    selectedDetail?.tournament.descriptionRu ?? ""
  );
  const [editDescUz, setEditDescUz] = useState(
    selectedDetail?.tournament.descriptionUz ?? ""
  );
  const [editRulesRu, setEditRulesRu] = useState(
    selectedDetail?.tournament.rulesRu ?? ""
  );
  const [editRulesUz, setEditRulesUz] = useState(
    selectedDetail?.tournament.rulesUz ?? ""
  );

  // Confirmation dialogs for irreversible / lifecycle / removal actions
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmAction, setConfirmAction] =
    useState<OrganizerConfirmAction | null>(null);

  // Per-entry review note drafts
  const [entryNotes, setEntryNotes] = useState<Record<string, string>>({});

  // Create group state
  const [groupCode, setGroupCode] = useState("A");
  const [groupName, setGroupName] = useState("Group A");
  const [advancingCount, setAdvancingCount] = useState("2");

  // Assign team to group state
  const [assignGroupId, setAssignGroupId] = useState(
    selectedDetail?.groups[0]?.id ?? ""
  );
  const [assignTeamId, setAssignTeamId] = useState("");

  // Schedule match state
  const [matchStage, setMatchStage] = useState<MatchStage>("GROUP");
  const [matchGroupId, setMatchGroupId] = useState(
    selectedDetail?.groups[0]?.id ?? ""
  );
  const [roundName, setRoundName] = useState("1");
  const [homeTeamId, setHomeTeamId] = useState("");
  const [awayTeamId, setAwayTeamId] = useState("");
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [nextMatchId, setNextMatchId] = useState("");
  const [nextMatchSlot, setNextMatchSlot] = useState<"HOME" | "AWAY">("HOME");
  const [loserNextMatchId, setLoserNextMatchId] = useState("");
  const [loserNextMatchSlot, setLoserNextMatchSlot] = useState<"HOME" | "AWAY">(
    "HOME"
  );

  // Per-match inline score & event inputs
  const [scores, setScores] = useState<
    Record<
      string,
      { home: string; away: string; penH: string; penA: string; ref: string }
    >
  >({});
  const [eventDrafts, setEventDrafts] = useState<
    Record<
      string,
      {
        teamId: string;
        playerId: string;
        eventType: string;
        minute: string;
        note: string;
      }
    >
  >({});

  async function apiCall(
    url: string,
    method: "POST" | "PATCH" | "PUT" | "DELETE",
    payload?: unknown,
    successText?: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers:
          payload !== undefined
            ? { "Content-Type": "application/json" }
            : undefined,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return null;
      }
      if (successText) setNotice(successText);
      announceSaved();
      router.refresh();
      return data;
    } catch {
      setError(t.common.networkError);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTournament(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiCall(
      "/api/tournaments",
      "POST",
      {
        seasonId,
        sportSlug: sportSlug || "football",
        name: newName,
        format,
        scoringMode,
        tier,
        isRated: division === "OPEN" ? false : isRated,
        division,
        status: "REGISTRATION_OPEN",
        maxTeams: Number(maxTeams),
        minRosterSize: Number(minRoster),
        maxRosterSize: Number(maxRoster),
        startsAt: startsAtLocal ? new Date(startsAtLocal).toISOString() : null,
        endsAt: endsAtLocal ? new Date(endsAtLocal).toISOString() : null,
        rulesRu,
        rulesUz,
      },
      t.organizer.tournamentCreated
    );
    if (res?.tournament?.id) {
      setNewName("");
      setRulesRu("");
      setRulesUz("");
      setStartsAtLocal("");
      setEndsAtLocal("");
      router.push(`/organizer?tournament=${res.tournament.id}`);
    }
  }

  async function handleUpdateTournament(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDetail) return;
    await apiCall(
      `/api/tournaments/${selectedDetail.tournament.id}`,
      "PATCH",
      {
        name: editName,
        maxTeams: Number(editMaxTeams),
        minRosterSize: Number(editMinRoster),
        maxRosterSize: Number(editMaxRoster),
        startsAt: editStartsAt ? new Date(editStartsAt).toISOString() : null,
        endsAt: editEndsAt ? new Date(editEndsAt).toISOString() : null,
        descriptionRu: editDescRu,
        descriptionUz: editDescUz,
        rulesRu: editRulesRu,
        rulesUz: editRulesUz,
      },
      t.organizer.tournamentUpdated
    );
  }

  async function handleConfirmComplete() {
    if (!selectedDetail) return;
    const res = await apiCall(
      `/api/tournaments/${selectedDetail.tournament.id}/complete`,
      "POST",
      {},
      t.organizer.tournamentCompleted
    );
    if (res) {
      setConfirmCompleteOpen(false);
    }
  }

  async function handleConfirmLifecycleOrRemoval() {
    if (!selectedDetail || !confirmAction) return;
    const trnId = selectedDetail.tournament.id;

    if (confirmAction.type === "DELETE_DRAFT") {
      const res = await apiCall(
        `/api/tournaments/${trnId}`,
        "DELETE",
        undefined,
        t.organizer.tournamentDeleted
      );
      setConfirmAction(null);
      if (res) {
        router.push("/organizer");
      }
      return;
    }

    if (confirmAction.type === "CANCEL_TOURNAMENT") {
      await apiCall(
        `/api/tournaments/${trnId}/lifecycle`,
        "POST",
        { action: "CANCEL" },
        t.organizer.tournamentCancelled
      );
      setConfirmAction(null);
      return;
    }

    if (confirmAction.type === "ARCHIVE_TOURNAMENT") {
      await apiCall(
        `/api/tournaments/${trnId}/lifecycle`,
        "POST",
        { action: "ARCHIVE" },
        t.organizer.tournamentArchived
      );
      setConfirmAction(null);
      return;
    }

    if (confirmAction.type === "RESTORE_TOURNAMENT") {
      await apiCall(
        `/api/tournaments/${trnId}/lifecycle`,
        "POST",
        { action: "RESTORE" },
        t.organizer.tournamentRestored
      );
      setConfirmAction(null);
      return;
    }

    if (confirmAction.type === "REMOVE_TEAM") {
      await apiCall(
        `/api/tournaments/${trnId}/entries/${confirmAction.entryId}`,
        "DELETE",
        undefined,
        t.organizer.teamRemovedFromTournament
      );
      setConfirmAction(null);
      return;
    }

    if (confirmAction.type === "REMOVE_PARTICIPANT") {
      await apiCall(
        `/api/tournaments/${trnId}/entries/${confirmAction.entryId}/players/${confirmAction.playerId}`,
        "DELETE",
        undefined,
        t.organizer.participantRemovedFromRoster
      );
      setConfirmAction(null);
    }
  }

  const approvedEntries =
    selectedDetail?.entries.filter((e) => e.status === "APPROVED") ?? [];
  const pendingEntriesCount =
    selectedDetail?.entries.filter((e) => e.status === "PENDING").length ?? 0;
  const activeOrOpenCount = tournaments.filter(
    (tr) =>
      !tr.archivedAt &&
      (tr.status === "ACTIVE" || tr.status === "REGISTRATION_OPEN")
  ).length;
  const isArchived = Boolean(selectedDetail?.tournament.archivedAt);
  const isTournamentClosed =
    isArchived ||
    selectedDetail?.tournament.status === "COMPLETED" ||
    selectedDetail?.tournament.status === "CANCELLED";

  return (
    <div className="flex flex-col gap-8 sm:gap-10">
      {error ? (
        <ToastBanner
          kind="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      ) : null}
      {notice ? (
        <ToastBanner
          kind="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      ) : null}

      {/* Organizer KPI Overview Strip */}
      <div
        data-testid="organizer-kpi-strip"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 sm:gap-4"
      >
        <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-subtle-foreground sm:text-sm">
            <Trophy className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{t.nav.tournaments}</span>
          </span>
          <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
            {tournaments.length}
          </p>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-subtle-foreground sm:text-sm">
            <Layers className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{t.tournamentsPage.statusTabs.active}</span>
          </span>
          <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
            {activeOrOpenCount}
          </p>
        </div>

        <div
          className={`flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border bg-surface p-4 sm:p-5 ${
            pendingEntriesCount > 0 ? "border-primary/45" : "border-border"
          }`}
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-subtle-foreground sm:text-sm">
            <ClipboardCheck
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.nav.applications}</span>
          </span>
          <div className="flex items-baseline gap-2">
            <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
              {selectedDetail ? selectedDetail.entries.length : 0}
            </p>
            {pendingEntriesCount > 0 ? (
              <Badge variant="warning">{pendingEntriesCount}</Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4 sm:p-5">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-subtle-foreground sm:text-sm">
            <Calendar
              className="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span>{t.tournamentsPage.matchesLabel}</span>
          </span>
          <p className="tabular-nums-mono font-display text-2xl font-extrabold text-foreground sm:text-3xl">
            {selectedDetail ? selectedDetail.matches.length : 0}
          </p>
        </div>
      </div>

      {/* Managed Tournaments Selector + Create Tournament */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
            {t.nav.tournaments} ({tournaments.length})
          </h2>
          {tournaments.length === 0 ? (
            <EmptyState message={t.common.noData} />
          ) : (
            <div className="flex flex-col gap-3">
              {tournaments.map((trn) => {
                const isSelected = selectedDetail?.tournament.id === trn.id;
                return (
                  <Link
                    key={trn.id}
                    href={`/organizer?tournament=${trn.id}`}
                    className={`bsl-card-interactive hover-lift-card flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border p-4 ${
                      isSelected
                        ? "border-primary/60 border-l-[3px] border-l-primary bg-surface-raised"
                        : "border-border bg-surface"
                    }`}
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-display text-base font-bold text-foreground sm:text-lg">
                        {trn.name}
                      </span>
                      <span className="text-xs text-subtle-foreground sm:text-sm">
                        {displaySeasonName(trn.seasonName, locale)} ·{" "}
                        {locale === "uz" ? trn.sportNameUz : trn.sportNameRu} ·{" "}
                        {t.marra.scoringModes[trn.scoringMode]} ·{" "}
                        {t.marra.tiers[trn.tier]}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <TournamentStatusBadge status={trn.status} t={t} />
                      {trn.archivedAt ? (
                        <Badge variant="neutral">{t.organizer.archivedBadge}</Badge>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <form
          onSubmit={handleCreateTournament}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-5"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.organizer.createTournament}
          </h2>
          <Field label={t.organizer.tournamentNameLabel} htmlFor="org-trn-name" required>
            <Input
              id="org-trn-name"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t.rankingsPage.seasonSelect} htmlFor="org-season" required>
              <Select
                id="org-season"
                value={seasonId}
                onChange={(e) => setSeasonId(e.target.value)}
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {displaySeasonName(s.name, locale)}
                  </option>
                ))}
              </Select>
            </Field>
            {disciplines.length > 0 ? (
              <Field
                label={t.marra.ops.organizer.disciplineLabel}
                htmlFor="org-discipline"
                required
              >
                <Select
                  id="org-discipline"
                  value={sportSlug}
                  onChange={(e) => {
                    const nextSlug = e.target.value;
                    setSportSlug(nextSlug);
                    const matched = disciplines.find(
                      (d) => d.slug === nextSlug
                    );
                    if (matched) {
                      setScoringMode(matched.defaultScoringMode);
                    }
                  }}
                >
                  {disciplines.map((d) => (
                    <option key={d.id} value={d.slug}>
                      {locale === "uz" ? d.nameUz : d.nameRu} (
                      {t.marra.categories[d.category]})
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Field label={t.tournamentsPage.formatLabel} htmlFor="org-format">
                <Select
                  id="org-format"
                  value={format}
                  onChange={(e) =>
                    setFormat(e.target.value as TournamentFormat)
                  }
                >
                  <option value="GROUP_AND_KNOCKOUT">
                    {t.tournamentFormat.GROUP_AND_KNOCKOUT}
                  </option>
                  <option value="LEAGUE">{t.tournamentFormat.LEAGUE}</option>
                  <option value="KNOCKOUT">
                    {t.tournamentFormat.KNOCKOUT}
                  </option>
                </Select>
              </Field>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field
              label={t.marra.ops.organizer.scoringModeLabel}
              htmlFor="org-scoring-mode"
            >
              <Select
                id="org-scoring-mode"
                value={scoringMode}
                onChange={(e) => setScoringMode(e.target.value as ScoringMode)}
              >
                <option value="ELO">{t.marra.scoringModes.ELO}</option>
                <option value="NON_ELO">{t.marra.scoringModes.NON_ELO}</option>
              </Select>
            </Field>
            <Field label={t.marra.ops.organizer.tierLabel} htmlFor="org-tier">
              <Select
                id="org-tier"
                value={tier}
                onChange={(e) => setTier(e.target.value as TournamentTier)}
              >
                <option value="LOCAL">{t.marra.tiers.LOCAL}</option>
                <option value="CITY">{t.marra.tiers.CITY}</option>
                <option value="NATIONAL">{t.marra.tiers.NATIONAL}</option>
              </Select>
            </Field>
            {disciplines.length > 0 ? (
              <Field label={t.tournamentsPage.formatLabel} htmlFor="org-format">
                <Select
                  id="org-format"
                  value={format}
                  onChange={(e) =>
                    setFormat(e.target.value as TournamentFormat)
                  }
                >
                  <option value="GROUP_AND_KNOCKOUT">
                    {t.tournamentFormat.GROUP_AND_KNOCKOUT}
                  </option>
                  <option value="LEAGUE">{t.tournamentFormat.LEAGUE}</option>
                  <option value="KNOCKOUT">
                    {t.tournamentFormat.KNOCKOUT}
                  </option>
                </Select>
              </Field>
            ) : null}
          </div>

          <Field label={t.marra.ops.organizer.divisionLabel} htmlFor="org-division">
            <Select
              id="org-division"
              value={division}
              onChange={(e) => setDivision(e.target.value as TournamentDivision)}
            >
              <option value="UNIVERSITY">{t.marra.divisionNames.UNIVERSITY}</option>
              <option value="CORPORATE">{t.marra.divisionNames.CORPORATE}</option>
              <option value="SCHOOL">{t.marra.divisionNames.SCHOOL}</option>
              <option value="OPEN">{t.marra.divisionNames.OPEN}</option>
            </Select>
          </Field>
          {division === "OPEN" ? (
            <p className="text-xs text-muted-foreground">
              {t.marra.ops.organizer.openUnratedNote}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-surface-raised px-3.5 py-2.5 text-xs">
            <span className="text-muted-foreground">
              {t.marra.ops.organizer.tierPresetPrefix}{" "}
              <strong className="tabular-nums-mono text-foreground">
                {formatTierPreset(tier)}
              </strong>
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-foreground">
              <input
                type="checkbox"
                checked={division === "OPEN" ? false : isRated}
                disabled={division === "OPEN"}
                onChange={(e) => setIsRated(e.target.checked)}
                className="size-4 rounded border-border accent-[var(--color-accent)]"
              />
              <span>{t.marra.ops.organizer.isRatedLabel}</span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t.organizer.maxTeamsLabel} htmlFor="org-max-teams">
              <Input
                id="org-max-teams"
                type="number"
                min={2}
                max={64}
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
              />
            </Field>
            <Field label={t.organizer.minRosterLabel} htmlFor="org-min-roster">
              <Input
                id="org-min-roster"
                type="number"
                min={1}
                max={30}
                value={minRoster}
                onChange={(e) => setMinRoster(e.target.value)}
              />
            </Field>
            <Field label={t.organizer.maxRosterLabel} htmlFor="org-max-roster">
              <Input
                id="org-max-roster"
                type="number"
                min={1}
                max={40}
                value={maxRoster}
                onChange={(e) => setMaxRoster(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t.organizer.startsAtLabel} htmlFor="org-starts-at">
              <Input
                id="org-starts-at"
                type="datetime-local"
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
              />
            </Field>
            <Field label={t.organizer.endsAtLabel} htmlFor="org-ends-at">
              <Input
                id="org-ends-at"
                type="datetime-local"
                value={endsAtLocal}
                onChange={(e) => setEndsAtLocal(e.target.value)}
              />
            </Field>
          </div>
          <Field label={t.organizer.rulesRuLabel} htmlFor="org-rules">
            <Textarea
              id="org-rules"
              value={rulesRu}
              onChange={(e) => setRulesRu(e.target.value)}
            />
          </Field>
          <Field label={t.organizer.rulesUzLabel} htmlFor="org-rules-uz">
            <Textarea
              id="org-rules-uz"
              value={rulesUz}
              onChange={(e) => setRulesUz(e.target.value)}
            />
          </Field>
          <Button type="submit" loading={busy} disabled={seasons.length === 0}>
            {t.common.create}
          </Button>
        </form>
      </div>

      {/* Selected Tournament Operations */}
      {selectedDetail ? (
        <div className="flex flex-col gap-8 border-t border-border pt-8 sm:gap-10 sm:pt-10">
          <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-1.5">
                <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                  {selectedDetail.tournament.name}
                </h2>
                <Link
                  href={`/tournaments/${selectedDetail.tournament.id}`}
                  className="group inline-flex w-fit items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-primary"
                >
                  <span>{t.organizer.openPublicPage}</span>
                  <ArrowUpRight
                    className="size-3.5 text-subtle-foreground transition-[transform,color] duration-[230ms] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-3">
              {isArchived ? (
                <>
                  <TournamentStatusBadge
                    status={selectedDetail.tournament.status}
                    t={t}
                  />
                  <Badge variant="neutral">{t.organizer.archivedBadge}</Badge>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      setConfirmAction({ type: "RESTORE_TOURNAMENT" })
                    }
                  >
                    {t.organizer.restoreTournament}
                  </Button>
                </>
              ) : (
                <>
                  {selectedDetail.tournament.status !== "COMPLETED" ? (
                    <>
                      <Select
                        aria-label={t.tournamentsPage.statusFilter}
                        value={selectedDetail.tournament.status}
                        disabled={busy}
                        onChange={(e) => {
                          const nextStatus = e.target.value as TournamentStatus;
                          if (nextStatus === "CANCELLED") {
                            setConfirmAction({ type: "CANCEL_TOURNAMENT" });
                            return;
                          }
                          apiCall(
                            `/api/tournaments/${selectedDetail.tournament.id}`,
                            "PATCH",
                            { status: nextStatus },
                            t.organizer.statusUpdated
                          );
                        }}
                        className="w-auto"
                      >
                        {(
                          [
                            "UPCOMING",
                            "REGISTRATION_OPEN",
                            "REGISTRATION_CLOSED",
                            "ACTIVE",
                            "CANCELLED",
                          ] as const
                        ).map((st) => (
                          <option key={st} value={st}>
                            {t.tournamentStatus[st]}
                          </option>
                        ))}
                      </Select>

                      {selectedDetail.tournament.status !== "CANCELLED" ? (
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => setConfirmCompleteOpen(true)}
                        >
                          {t.organizer.completeTournament}
                        </Button>
                      ) : null}

                      {selectedDetail.tournament.status !== "CANCELLED" ? (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            setConfirmAction({ type: "CANCEL_TOURNAMENT" })
                          }
                        >
                          {t.organizer.cancelTournament}
                        </Button>
                      ) : null}
                    </>
                  ) : (
                    <TournamentStatusBadge status="COMPLETED" t={t} />
                  )}

                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      setConfirmAction({ type: "ARCHIVE_TOURNAMENT" })
                    }
                  >
                    {t.organizer.archiveTournament}
                  </Button>

                  {selectedDetail.tournament.canDeleteDraft ? (
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() =>
                        setConfirmAction({ type: "DELETE_DRAFT" })
                      }
                    >
                      {t.organizer.deleteDraft}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
            </div>

            <nav
              aria-label={t.tournamentsPage.quickJumpLabel}
              data-testid="organizer-quick-jump"
              className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5"
            >
              <a
                href="#org-entries"
                className="bsl-pill-interactive rounded-[var(--radius-sm)] border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground sm:text-sm"
              >
                {t.organizer.entriesSection} ({selectedDetail.entries.length})
              </a>
              <a
                href="#org-groups"
                className="bsl-pill-interactive rounded-[var(--radius-sm)] border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground sm:text-sm"
              >
                {t.organizer.groupsSection} ({selectedDetail.groups.length})
              </a>
              <a
                href="#org-matches"
                className="bsl-pill-interactive rounded-[var(--radius-sm)] border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground sm:text-sm"
              >
                {t.organizer.matchesSection} ({selectedDetail.matches.length})
              </a>
            </nav>
          </div>

          {isArchived ? (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-border-strong bg-surface-raised px-5 py-4 text-sm text-muted-foreground"
            >
              {t.organizer.archivedReadOnlyNotice}
            </div>
          ) : null}

          {/* Edit Tournament Parameters & Rules */}
          {!isArchived && selectedDetail.tournament.status !== "COMPLETED" ? (
            <details className="rounded-[var(--radius-md)] border border-border bg-surface p-5">
              <summary className="cursor-pointer font-display text-lg font-bold text-foreground hover:text-primary">
                {t.organizer.editTournamentTitle}
              </summary>
              <form
                onSubmit={handleUpdateTournament}
                className="mt-5 flex flex-col gap-4 border-t border-border pt-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Field
                    label={t.organizer.tournamentNameLabel}
                    htmlFor="edit-trn-name"
                    className="sm:col-span-2"
                    required
                  >
                    <Input
                      id="edit-trn-name"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </Field>
                  <Field label={t.organizer.maxTeamsLabel} htmlFor="edit-trn-max-teams">
                    <Input
                      id="edit-trn-max-teams"
                      type="number"
                      min={2}
                      max={64}
                      value={editMaxTeams}
                      onChange={(e) => setEditMaxTeams(e.target.value)}
                    />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t.organizer.minRosterLabel} htmlFor="edit-trn-min-roster">
                      <Input
                        id="edit-trn-min-roster"
                        type="number"
                        min={1}
                        max={30}
                        value={editMinRoster}
                        onChange={(e) => setEditMinRoster(e.target.value)}
                      />
                    </Field>
                    <Field label={t.organizer.maxRosterLabel} htmlFor="edit-trn-max-roster">
                      <Input
                        id="edit-trn-max-roster"
                        type="number"
                        min={1}
                        max={40}
                        value={editMaxRoster}
                        onChange={(e) => setEditMaxRoster(e.target.value)}
                      />
                    </Field>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label={t.organizer.startsAtLabel} htmlFor="edit-trn-starts">
                    <Input
                      id="edit-trn-starts"
                      type="datetime-local"
                      value={editStartsAt}
                      onChange={(e) => setEditStartsAt(e.target.value)}
                    />
                  </Field>
                  <Field label={t.organizer.endsAtLabel} htmlFor="edit-trn-ends">
                    <Input
                      id="edit-trn-ends"
                      type="datetime-local"
                      value={editEndsAt}
                      onChange={(e) => setEditEndsAt(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label={t.organizer.descriptionRuLabel} htmlFor="edit-trn-desc-ru">
                    <Textarea
                      id="edit-trn-desc-ru"
                      value={editDescRu}
                      onChange={(e) => setEditDescRu(e.target.value)}
                    />
                  </Field>
                  <Field label={t.organizer.descriptionUzLabel} htmlFor="edit-trn-desc-uz">
                    <Textarea
                      id="edit-trn-desc-uz"
                      value={editDescUz}
                      onChange={(e) => setEditDescUz(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label={t.organizer.rulesRuLabel} htmlFor="edit-trn-rules-ru">
                    <Textarea
                      id="edit-trn-rules-ru"
                      value={editRulesRu}
                      onChange={(e) => setEditRulesRu(e.target.value)}
                    />
                  </Field>
                  <Field label={t.organizer.rulesUzLabel} htmlFor="edit-trn-rules-uz">
                    <Textarea
                      id="edit-trn-rules-uz"
                      value={editRulesUz}
                      onChange={(e) => setEditRulesUz(e.target.value)}
                    />
                  </Field>
                </div>
                <div>
                  <Button type="submit" variant="secondary" loading={busy}>
                    {t.common.save}
                  </Button>
                </div>
              </form>
            </details>
          ) : null}

          {/* 1. Tournament Entries Review */}
          <section id="org-entries" className="flex scroll-mt-24 flex-col gap-4">
            <h3 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {t.organizer.entriesSection} ({selectedDetail.entries.length})
            </h3>
            {selectedDetail.entries.length === 0 ? (
              <EmptyState message={t.common.noData} />
            ) : (
              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh>{t.nav.teams}</DataTh>
                      <DataTh>{t.nav.banks}</DataTh>
                      <DataTh align="right">{t.tournamentsPage.rosterLimits}</DataTh>
                      <DataTh>{t.tournamentsPage.statusFilter}</DataTh>
                      <DataTh>{t.common.notes}</DataTh>
                      <DataTh align="right">{t.common.actions}</DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDetail.entries.map((entry) => (
                      <tr key={entry.id} className="bsl-row-interactive hover-lift-row">
                        <DataTd className="font-semibold text-foreground">
                          {entry.teamName}
                        </DataTd>
                        <DataTd className="text-muted-foreground">
                          {entry.bankName}
                        </DataTd>
                        <DataTd align="right" className="tabular-nums-mono">
                          {entry.rosterCount}
                        </DataTd>
                        <DataTd>
                          <EntryStatusBadge status={entry.status} t={t} />
                        </DataTd>
                        <DataTd>
                          {!isTournamentClosed ? (
                            <Input
                              aria-label={`${t.common.notes} (${entry.teamName})`}
                              placeholder={t.common.reviewNotesOptional}
                              value={entryNotes[entry.id] ?? ""}
                              onChange={(e) =>
                                setEntryNotes((prev) => ({
                                  ...prev,
                                  [entry.id]: e.target.value,
                                }))
                              }
                              className="min-w-[160px]"
                            />
                          ) : (
                            <span className="text-xs text-subtle-foreground">—</span>
                          )}
                        </DataTd>
                        <DataTd align="right">
                          {!isTournamentClosed ? (
                            <div className="flex justify-end gap-2">
                              {entry.status !== "APPROVED" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      `/api/tournaments/${selectedDetail.tournament.id}/entries/${entry.id}`,
                                      "PATCH",
                                      {
                                        decision: "APPROVED",
                                        reviewNotes: entryNotes[entry.id] ?? "",
                                      },
                                      t.organizer.entryApproved
                                    )
                                  }
                                >
                                  {t.common.approve}
                                </Button>
                              ) : null}
                              {entry.status !== "REJECTED" ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busy}
                                  onClick={() =>
                                    apiCall(
                                      `/api/tournaments/${selectedDetail.tournament.id}/entries/${entry.id}`,
                                      "PATCH",
                                      {
                                        decision: "REJECTED",
                                        reviewNotes: entryNotes[entry.id] ?? "",
                                      },
                                      t.organizer.entryRejected
                                    )
                                  }
                                >
                                  {t.common.reject}
                                </Button>
                              ) : null}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  setConfirmAction({
                                    type: "REMOVE_TEAM",
                                    entryId: entry.id,
                                    teamName: entry.teamName,
                                  })
                                }
                              >
                                {t.organizer.removeFromTournament}
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-subtle-foreground">—</span>
                          )}
                        </DataTd>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataTableWrap>
            )}

            {/* Tournament Roster Participants per Entry */}
            {selectedDetail.entries.filter(
              (entry) =>
                entry.status === "APPROVED" || entry.status === "PENDING"
            ).length > 0 ? (
              <div className="flex flex-col gap-2">
                {selectedDetail.entries
                  .filter(
                    (entry) =>
                      entry.status === "APPROVED" || entry.status === "PENDING"
                  )
                  .map((entry) => {
                    const roster =
                      selectedDetail.teamPlayers?.[entry.teamId] ?? [];
                    return (
                      <details
                        key={`roster-${entry.id}`}
                        className="rounded-[var(--radius-md)] border border-border bg-surface px-4 py-3"
                      >
                        <summary className="cursor-pointer text-sm font-semibold text-foreground hover:text-primary">
                          {t.organizer.rosterToggle}: {entry.teamName} ({roster.length})
                        </summary>
                        {roster.length === 0 ? (
                          <p className="mt-3 text-sm text-subtle-foreground">
                            {t.organizer.noRosterPlayers}
                          </p>
                        ) : (
                          <ul className="mt-3 flex flex-col divide-y divide-border/60 border-t border-border pt-2">
                            {roster.map((player) => {
                              const hasSafeCert = Boolean(
                                player.hemisCertificateUrl &&
                                  isSafeHttpsUrl(player.hemisCertificateUrl)
                              );
                              const hasHemisData = Boolean(
                                player.hemisStudentId ||
                                  player.hemisCertificateUrl
                              );
                              return (
                                <li
                                  key={player.id}
                                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                                >
                                  <div className="flex flex-wrap items-center gap-2 text-foreground">
                                    <span className="tabular-nums-mono text-subtle-foreground">
                                      {player.jerseyNumber != null
                                        ? `#${player.jerseyNumber}`
                                        : "—"}
                                    </span>
                                    <span className="font-medium">
                                      {player.fullName}
                                    </span>
                                    <span className="text-xs text-subtle-foreground">
                                      {t.positions[
                                        player.position as PlayerPosition
                                      ] ?? player.position}
                                    </span>
                                    {player.hemisVerifiedAt ? (
                                      <Badge variant="success">
                                        <ShieldCheck
                                          className="mr-1 size-3"
                                          aria-hidden="true"
                                        />
                                        {t.marra.ops.hemis.verified}
                                      </Badge>
                                    ) : hasHemisData ? (
                                      <Badge variant="warning">
                                        {t.marra.ops.hemis.pending}
                                      </Badge>
                                    ) : (
                                      <Badge variant="neutral">
                                        {t.marra.ops.hemis.notProvided}
                                      </Badge>
                                    )}
                                    {player.hemisStudentId ? (
                                      <span className="tabular-nums-mono text-xs text-subtle-foreground">
                                        HEMIS: {player.hemisStudentId}
                                      </span>
                                    ) : null}
                                    {hasSafeCert ? (
                                      <a
                                        href={player.hemisCertificateUrl!}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                      >
                                        <span>
                                          {t.marra.ops.hemis.openCert}
                                        </span>
                                        <ExternalLink
                                          className="size-3"
                                          aria-hidden="true"
                                        />
                                      </a>
                                    ) : null}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {hasHemisData || player.hemisVerifiedAt ? (
                                      <Button
                                        size="sm"
                                        variant={
                                          player.hemisVerifiedAt
                                            ? "ghost"
                                            : "secondary"
                                        }
                                        disabled={busy}
                                        onClick={() =>
                                          apiCall(
                                            `/api/players/${player.id}/verify-hemis`,
                                            "POST",
                                            {
                                              verified: !player.hemisVerifiedAt,
                                            },
                                            player.hemisVerifiedAt
                                              ? t.marra.ops.hemis.revokedNotice
                                              : t.marra.ops.hemis.verifiedNotice
                                          )
                                        }
                                      >
                                        {player.hemisVerifiedAt
                                          ? t.marra.ops.hemis.revokeAction
                                          : t.marra.ops.hemis.verifyAction}
                                      </Button>
                                    ) : null}
                                    {!isTournamentClosed ? (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        disabled={busy}
                                        onClick={() =>
                                          setConfirmAction({
                                            type: "REMOVE_PARTICIPANT",
                                            entryId: entry.id,
                                            playerId: player.id,
                                            playerName: player.fullName,
                                            teamName: entry.teamName,
                                          })
                                        }
                                      >
                                        {t.organizer.removeFromRoster}
                                      </Button>
                                    ) : null}
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </details>
                    );
                  })}
              </div>
            ) : null}
          </section>

          {/* Academic / Non-ELO Placements Submission */}
          {!isTournamentClosed &&
          (selectedDetail.tournament.disciplineCategory === "ACADEMICS" ||
            selectedDetail.tournament.scoringMode === "NON_ELO") ? (
            <AcademicPlacementsPanel
              tournamentId={selectedDetail.tournament.id}
              disciplineId={selectedDetail.tournament.sportId}
              tier={selectedDetail.tournament.tier}
              verifiedOrgs={verifiedOrgs}
              verifiedTeams={verifiedTeams}
              t={t}
              onSuccess={(msg) => {
                setError(null);
                setNotice(msg);
              }}
              onError={(msg) => {
                setNotice(null);
                setError(msg);
              }}
            />
          ) : null}

          {/* 2. Groups & Team Assignment (only the group + playoff format has groups;
              a league gets its single table automatically, a knockout is drawn) */}
          <section id="org-groups" className="flex scroll-mt-24 flex-col gap-6">
            {!isTournamentClosed &&
            selectedDetail.tournament.format === "GROUP_AND_KNOCKOUT" ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    apiCall(
                      `/api/tournaments/${selectedDetail.tournament.id}/groups`,
                      "POST",
                      {
                        code: groupCode,
                        name: groupName,
                        advancingCount: Number(advancingCount) || 2,
                      },
                      t.organizer.groupCreated
                    );
                  }}
                  className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                >
                  <h3 className="font-display text-xl font-bold text-foreground">
                    {t.organizer.groupsSection}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <Field label={t.organizer.groupCodeLabel} htmlFor="grp-code">
                      <Input
                        id="grp-code"
                        value={groupCode}
                        onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                        maxLength={6}
                        required
                      />
                    </Field>
                    <Field
                      label={t.organizer.groupNameLabel}
                      htmlFor="grp-name"
                      className="sm:col-span-2"
                    >
                      <Input
                        id="grp-name"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        required
                      />
                    </Field>
                    <Field label={t.organizer.advancingCountLabel} htmlFor="grp-advancing">
                      <Input
                        id="grp-advancing"
                        type="number"
                        min={1}
                        max={8}
                        value={advancingCount}
                        onChange={(e) => setAdvancingCount(e.target.value)}
                        required
                      />
                    </Field>
                  </div>
                  <Button type="submit" variant="secondary" loading={busy}>
                    {t.common.create}
                  </Button>
                </form>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const gid = assignGroupId || selectedDetail.groups[0]?.id;
                    const tid = assignTeamId || approvedEntries[0]?.teamId;
                    if (!gid || !tid) return;
                    apiCall(
                      `/api/tournaments/${selectedDetail.tournament.id}/groups`,
                      "PUT",
                      { groupId: gid, teamId: tid },
                      t.organizer.teamAssigned
                    );
                  }}
                  className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                >
                  <h3 className="font-display text-xl font-bold text-foreground">
                    {t.organizer.assignTeamTitle}
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label={t.organizer.groupLabel} htmlFor="asgn-group">
                      <Select
                        id="asgn-group"
                        value={assignGroupId || selectedDetail.groups[0]?.id || ""}
                        onChange={(e) => setAssignGroupId(e.target.value)}
                      >
                        {selectedDetail.groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.code})
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label={t.nav.teams} htmlFor="asgn-team">
                      <Select
                        id="asgn-team"
                        value={assignTeamId || approvedEntries[0]?.teamId || ""}
                        onChange={(e) => setAssignTeamId(e.target.value)}
                      >
                        {approvedEntries.map((e) => (
                          <option key={e.teamId} value={e.teamId}>
                            {e.teamName}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Button
                    type="submit"
                    variant="secondary"
                    loading={busy}
                    disabled={
                      selectedDetail.groups.length === 0 ||
                      approvedEntries.length === 0
                    }
                  >
                    {t.common.save}
                  </Button>
                </form>
              </div>
            ) : null}

            {/* Current Groups Overview */}
            {selectedDetail.groups.length > 0 ? (
              <div className="flex flex-col gap-3">
                <h3 className="font-display text-lg font-bold text-foreground">
                  {t.organizer.groupsOverviewTitle}
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {selectedDetail.groups.map((g) => (
                    <div
                      key={g.id}
                      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                        <span className="font-display text-base font-bold text-foreground">
                          {g.name} ({g.code})
                        </span>
                        <span className="tabular-nums-mono text-xs text-subtle-foreground">
                          {t.tournamentsPage.advancingPrefix}
                          {g.advancingCount}
                          {t.tournamentsPage.advancingSuffix}
                        </span>
                      </div>
                      {g.standings.length === 0 ? (
                        <span className="text-sm text-subtle-foreground">
                          {t.organizer.noTeamsInGroup}
                        </span>
                      ) : (
                        <ul className="flex flex-col gap-1 text-sm">
                          {g.standings.map((row) => (
                            <li
                              key={row.teamId}
                              className="flex items-center justify-between gap-2 text-muted-foreground"
                            >
                              <span className="truncate font-medium text-foreground">
                                {row.rank}. {row.teamName}
                              </span>
                              <span className="tabular-nums-mono text-xs text-subtle-foreground">
                                {row.played} / {row.points} {t.common.pointsShort}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* 3. Schedule New Match */}
          {!isTournamentClosed ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                apiCall(
                  `/api/tournaments/${selectedDetail.tournament.id}/matches`,
                  "POST",
                  {
                    stage: matchStage,
                    groupId:
                      matchStage === "GROUP"
                        ? matchGroupId || selectedDetail.groups[0]?.id || null
                        : null,
                    roundName,
                    matchNumber: selectedDetail.matches.length + 1,
                    homeTeamId: homeTeamId || null,
                    awayTeamId: awayTeamId || null,
                    venueId: venueId || null,
                    scheduledAt: scheduledLocal
                      ? new Date(scheduledLocal).toISOString()
                      : null,
                    nextMatchId: nextMatchId || null,
                    nextMatchSlot: nextMatchId ? nextMatchSlot : null,
                    loserNextMatchId: loserNextMatchId || null,
                    loserNextMatchSlot: loserNextMatchId ? loserNextMatchSlot : null,
                  },
                  t.organizer.matchScheduled
                );
              }}
              className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
            >
              <h3 className="font-display text-xl font-bold text-foreground">
                {t.organizer.scheduleMatchTitle}
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field label={t.organizer.stageLabel} htmlFor="m-stage">
                  <Select
                    id="m-stage"
                    value={matchStage}
                    onChange={(e) => setMatchStage(e.target.value as MatchStage)}
                  >
                    {(
                      [
                        "GROUP",
                        "PLAY_IN",
                        "ROUND_OF_32",
                        "ROUND_OF_16",
                        "QUARTERFINAL",
                        "SEMIFINAL",
                        "THIRD_PLACE",
                        "FINAL",
                      ] as const
                    ).map((st) => (
                      <option key={st} value={st}>
                        {t.matchStage[st]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.organizer.roundLabel} htmlFor="m-round">
                  <Input
                    id="m-round"
                    value={roundName}
                    onChange={(e) => setRoundName(e.target.value)}
                    required
                  />
                </Field>
                {matchStage === "GROUP" ? (
                  <Field label={t.organizer.groupLabel} htmlFor="m-group">
                    <Select
                      id="m-group"
                      value={matchGroupId || selectedDetail.groups[0]?.id || ""}
                      onChange={(e) => setMatchGroupId(e.target.value)}
                    >
                      {selectedDetail.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : (
                  <Field label={t.organizer.nextMatchLabel} htmlFor="m-next">
                    <Select
                      id="m-next"
                      value={nextMatchId}
                      onChange={(e) => setNextMatchId(e.target.value)}
                    >
                      <option value="">{t.organizer.noneOption}</option>
                      {selectedDetail.matches
                        .filter((m) => m.stage !== "GROUP")
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            #{m.matchNumber} {displayRoundName(m.roundName, t.common)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <Field label={t.organizer.homeLabel} htmlFor="m-home">
                  <Select
                    id="m-home"
                    value={homeTeamId}
                    onChange={(e) => setHomeTeamId(e.target.value)}
                  >
                    <option value="">{t.common.tba}</option>
                    {approvedEntries.map((e) => (
                      <option key={e.teamId} value={e.teamId}>
                        {e.teamName}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.organizer.awayLabel} htmlFor="m-away">
                  <Select
                    id="m-away"
                    value={awayTeamId}
                    onChange={(e) => setAwayTeamId(e.target.value)}
                  >
                    <option value="">{t.common.tba}</option>
                    {approvedEntries.map((e) => (
                      <option key={e.teamId} value={e.teamId}>
                        {e.teamName}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.matchPage.venue} htmlFor="m-venue">
                  <Select
                    id="m-venue"
                    value={venueId}
                    onChange={(e) => setVenueId(e.target.value)}
                  >
                    <option value="">{t.common.tba}</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({formatCityName(v.city, locale)})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.matchPage.kickoff} htmlFor="m-time">
                  <Input
                    id="m-time"
                    type="datetime-local"
                    value={scheduledLocal}
                    onChange={(e) => setScheduledLocal(e.target.value)}
                  />
                </Field>
              </div>

              {matchStage !== "GROUP" ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {nextMatchId ? (
                    <Field label={t.organizer.winnerSlotLabel} htmlFor="m-next-slot">
                      <Select
                        id="m-next-slot"
                        value={nextMatchSlot}
                        onChange={(e) =>
                          setNextMatchSlot(e.target.value as "HOME" | "AWAY")
                        }
                      >
                        <option value="HOME">{t.organizer.slotHome}</option>
                        <option value="AWAY">{t.organizer.slotAway}</option>
                      </Select>
                    </Field>
                  ) : null}
                  <Field label={t.organizer.loserMatchLabel} htmlFor="m-loser-next">
                    <Select
                      id="m-loser-next"
                      value={loserNextMatchId}
                      onChange={(e) => setLoserNextMatchId(e.target.value)}
                    >
                      <option value="">{t.organizer.noneOption}</option>
                      {selectedDetail.matches
                        .filter((m) => m.stage === "THIRD_PLACE")
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            #{m.matchNumber} {displayRoundName(m.roundName, t.common)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                  {loserNextMatchId ? (
                    <Field label={t.organizer.loserSlotLabel} htmlFor="m-loser-slot">
                      <Select
                        id="m-loser-slot"
                        value={loserNextMatchSlot}
                        onChange={(e) =>
                          setLoserNextMatchSlot(e.target.value as "HOME" | "AWAY")
                        }
                      >
                        <option value="HOME">{t.organizer.slotHome}</option>
                        <option value="AWAY">{t.organizer.slotAway}</option>
                      </Select>
                    </Field>
                  ) : null}
                </div>
              ) : null}

              <div>
                <Button type="submit" variant="secondary" loading={busy}>
                  {t.common.create}
                </Button>
              </div>
            </form>
          ) : null}

          {/* Unresolved Group Tie-Breaker Controls */}
          {!isTournamentClosed &&
          selectedDetail.groups.some((g) => g.hasUnresolvedTie) ? (
            <section className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] p-6">
              <h3 className="font-display text-xl font-bold text-[var(--color-warning)]">
                {t.organizer.tiebreakTitle}
              </h3>
              {selectedDetail.groups
                .filter((g) => g.hasUnresolvedTie)
                .map((g) => {
                  const tied = g.standings.filter((s) => s.needsOrganizerTiebreak);
                  const reversed = [...tied].reverse();
                  return (
                    <div
                      key={g.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3"
                    >
                      <span className="text-sm text-foreground">
                        {g.name}: {tied.map((s) => s.teamName).join(" / ")}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            apiCall(
                              `/api/tournaments/${selectedDetail.tournament.id}/tiebreak`,
                              "POST",
                              {
                                groupId: g.id,
                                orderedTeamIds: tied.map((s) => s.teamId),
                              },
                              t.organizer.tiebreakResolved
                            )
                          }
                        >
                          {t.organizer.higherPrefix} {tied[0]?.teamName}
                        </Button>
                        {reversed[0] && reversed[0].teamId !== tied[0]?.teamId ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() =>
                              apiCall(
                                `/api/tournaments/${selectedDetail.tournament.id}/tiebreak`,
                                "POST",
                                {
                                  groupId: g.id,
                                  orderedTeamIds: reversed.map((s) => s.teamId),
                                },
                                t.organizer.tiebreakResolved
                              )
                            }
                          >
                            {t.organizer.higherPrefix} {reversed[0].teamName}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
            </section>
          ) : null}

          {/* 4. Matches Result & Status Management */}
          <section id="org-matches" className="flex scroll-mt-24 flex-col gap-4">
            <h3 className="font-display text-xl font-bold text-foreground sm:text-2xl">
              {t.organizer.matchesSection} ({selectedDetail.matches.length})
            </h3>

            {selectedDetail.tournament.format === "KNOCKOUT" &&
            !isTournamentClosed &&
            selectedDetail.matches.length === 0 ? (
              (() => {
                const approved = selectedDetail.entries.filter(
                  (e) => e.status === "APPROVED"
                ).length;
                const enough = approved >= MIN_TEAMS_TO_START;
                return (
                  <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5">
                    <p className="text-sm text-muted-foreground">
                      {t.organizer.drawHint}
                    </p>
                    <p className="text-sm text-foreground">
                      {t.organizer.drawApproved
                        .replace("{n}", String(approved))
                        .replace("{min}", String(MIN_TEAMS_TO_START))}
                    </p>
                    <div>
                      <Button
                        variant="primary"
                        disabled={busy || !enough}
                        onClick={() =>
                          apiCall(
                            `/api/tournaments/${selectedDetail.tournament.id}/draw`,
                            "POST",
                            {},
                            t.organizer.drawDone
                          )
                        }
                      >
                        {t.organizer.drawButton}
                      </Button>
                    </div>
                  </div>
                );
              })()
            ) : null}

            {selectedDetail.matches.length === 0 ? (
              <EmptyState message={t.common.noData} />
            ) : (
              <div className="flex flex-col gap-3">
                {selectedDetail.matches.map((m) => {
                  const sc = scores[m.id] ?? {
                    home: m.homeScore !== null ? String(m.homeScore) : "0",
                    away: m.awayScore !== null ? String(m.awayScore) : "0",
                    penH: m.homePenalties !== null ? String(m.homePenalties) : "",
                    penA: m.awayPenalties !== null ? String(m.awayPenalties) : "",
                    ref: m.refereeName ?? "",
                  };
                  const isKnockout = m.stage !== "GROUP";
                  const draftTeamId =
                    eventDrafts[m.id]?.teamId ?? m.homeTeamId ?? "";
                  const availablePlayers =
                    (draftTeamId && selectedDetail.teamPlayers?.[draftTeamId]) || [];

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <MatchStatusBadge status={m.status} t={t} />
                            <span className="text-xs text-subtle-foreground">
                              {t.matchStage[m.stage]} / {displayRoundName(m.roundName, t.common)}
                            </span>
                          </div>
                          <Link
                            href={`/matches/${m.id}`}
                            className="font-semibold text-foreground hover:text-primary"
                          >
                            {m.homeTeamName ?? m.homePlaceholder ?? t.common.tba}{" "}
                            vs{" "}
                            {m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba}
                          </Link>
                        </div>

                        {!isTournamentClosed ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {/* Match lifecycle controls */}
                            {m.homeTeamId &&
                            m.awayTeamId &&
                            (m.status === "SCHEDULED" || m.status === "POSTPONED") ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/matches/${m.id}/status`,
                                    "PATCH",
                                    { status: "LIVE" },
                                    t.organizer.matchLiveNotice
                                  )
                                }
                              >
                                {t.organizer.setLive}
                              </Button>
                            ) : null}

                            {m.status === "SCHEDULED" || m.status === "LIVE" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/matches/${m.id}/status`,
                                    "PATCH",
                                    { status: "POSTPONED" },
                                    t.organizer.matchStatusUpdated
                                  )
                                }
                              >
                                {t.organizer.postponeMatch}
                              </Button>
                            ) : null}

                            {m.status === "SCHEDULED" ||
                            m.status === "LIVE" ||
                            m.status === "POSTPONED" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/matches/${m.id}/status`,
                                    "PATCH",
                                    { status: "CANCELLED" },
                                    t.organizer.matchStatusUpdated
                                  )
                                }
                              >
                                {t.organizer.cancelMatch}
                              </Button>
                            ) : null}

                            {m.status === "POSTPONED" || m.status === "CANCELLED" ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() =>
                                  apiCall(
                                    `/api/matches/${m.id}/status`,
                                    "PATCH",
                                    { status: "SCHEDULED" },
                                    t.organizer.matchStatusUpdated
                                  )
                                }
                              >
                                {t.organizer.rescheduleMatch}
                              </Button>
                            ) : null}

                            {/* Score Confirmation Controls (disabled for cancelled matches) */}
                            {m.homeTeamId &&
                            m.awayTeamId &&
                            m.status !== "CANCELLED" ? (
                              <>
                                <Input
                                  type="number"
                                  min={0}
                                  max={50}
                                  aria-label={t.organizer.homeLabel}
                                  value={sc.home}
                                  onChange={(e) =>
                                    setScores((prev) => ({
                                      ...prev,
                                      [m.id]: { ...sc, home: e.target.value },
                                    }))
                                  }
                                  className="w-16 text-center tabular-nums-mono"
                                />
                                <span className="text-subtle-foreground">:</span>
                                <Input
                                  type="number"
                                  min={0}
                                  max={50}
                                  aria-label={t.organizer.awayLabel}
                                  value={sc.away}
                                  onChange={(e) =>
                                    setScores((prev) => ({
                                      ...prev,
                                      [m.id]: { ...sc, away: e.target.value },
                                    }))
                                  }
                                  className="w-16 text-center tabular-nums-mono"
                                />

                                {isKnockout ? (
                                  <>
                                    <span className="text-xs text-subtle-foreground">
                                      {t.organizer.penaltiesShort}
                                    </span>
                                    <Input
                                      type="number"
                                      min={0}
                                      max={30}
                                      placeholder="P1"
                                      aria-label={`${t.organizer.penaltiesShort} ${t.organizer.homeLabel}`}
                                      value={sc.penH}
                                      onChange={(e) =>
                                        setScores((prev) => ({
                                          ...prev,
                                          [m.id]: { ...sc, penH: e.target.value },
                                        }))
                                      }
                                      className="w-16 text-center tabular-nums-mono"
                                    />
                                    <Input
                                      type="number"
                                      min={0}
                                      max={30}
                                      placeholder="P2"
                                      aria-label={`${t.organizer.penaltiesShort} ${t.organizer.awayLabel}`}
                                      value={sc.penA}
                                      onChange={(e) =>
                                        setScores((prev) => ({
                                          ...prev,
                                          [m.id]: { ...sc, penA: e.target.value },
                                        }))
                                      }
                                      className="w-16 text-center tabular-nums-mono"
                                    />
                                  </>
                                ) : null}

                                <Input
                                  type="text"
                                  maxLength={120}
                                  placeholder={t.matchPage.referee}
                                  aria-label={t.matchPage.referee}
                                  value={sc.ref}
                                  onChange={(e) =>
                                    setScores((prev) => ({
                                      ...prev,
                                      [m.id]: { ...sc, ref: e.target.value },
                                    }))
                                  }
                                  className="w-40"
                                />

                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={async () => {
                                    const data = await apiCall(
                                      `/api/matches/${m.id}/result`,
                                      "POST",
                                      {
                                        homeScore: Number(sc.home),
                                        awayScore: Number(sc.away),
                                        homePenalties:
                                          isKnockout && sc.penH !== ""
                                            ? Number(sc.penH)
                                            : null,
                                        awayPenalties:
                                          isKnockout && sc.penA !== ""
                                            ? Number(sc.penA)
                                            : null,
                                        refereeName: sc.ref.trim() || undefined,
                                      }
                                    );
                                    if (data) {
                                      const fb = buildMatchConfirmFeedback(
                                        data,
                                        m.homeTeamName ?? t.organizer.homeLabel,
                                        m.awayTeamName ?? t.organizer.awayLabel,
                                        t
                                      );
                                      setMatchFeedback((prev) => ({
                                        ...prev,
                                        [m.id]: fb,
                                      }));
                                      setNotice(fb.message);
                                    }
                                  }}
                                >
                                  {t.organizer.confirmResult}
                                </Button>
                              </>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {matchFeedback[m.id] ? (
                        <div
                          role="status"
                          className={`rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium ${
                            matchFeedback[m.id]!.variant === "warning"
                              ? "border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] text-[var(--color-warning)]"
                              : matchFeedback[m.id]!.variant === "success"
                                ? "border-[var(--color-success)]/40 bg-[var(--color-success-bg)] text-[var(--color-success)]"
                                : "border-border bg-surface-raised text-muted-foreground"
                          }`}
                        >
                          {matchFeedback[m.id]!.message}
                        </div>
                      ) : null}

                      {!isTournamentClosed &&
                      m.homeTeamId &&
                      m.awayTeamId &&
                      m.status !== "CANCELLED" ? (
                        <details className="w-full border-t border-border/60 pt-3">
                          <summary
                            className={`${buttonVariants({ variant: "secondary", size: "sm" })} w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                          >
                            + {t.organizer.addEventToggle}
                          </summary>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Select
                              aria-label={t.nav.teams}
                              value={draftTeamId}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: e.target.value,
                                    playerId: "",
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: prev[m.id]?.minute ?? "45",
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-auto min-w-[140px]"
                            >
                              <option value={m.homeTeamId}>
                                {m.homeTeamName ?? t.organizer.homeLabel}
                              </option>
                              <option value={m.awayTeamId}>
                                {m.awayTeamName ?? t.organizer.awayLabel}
                              </option>
                            </Select>
                            <Select
                              aria-label={t.organizer.eventPlayerOptional}
                              value={eventDrafts[m.id]?.playerId ?? ""}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: draftTeamId,
                                    playerId: e.target.value,
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: prev[m.id]?.minute ?? "45",
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-auto min-w-[170px]"
                            >
                              <option value="">{t.organizer.eventPlayerOptional}</option>
                              {availablePlayers.map((pl) => (
                                <option key={pl.id} value={pl.id}>
                                  {pl.jerseyNumber != null ? `#${pl.jerseyNumber} ` : ""}
                                  {pl.fullName}
                                </option>
                              ))}
                            </Select>
                            <Select
                              aria-label={t.matchPage.eventsTitle}
                              value={eventDrafts[m.id]?.eventType ?? "GOAL"}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: draftTeamId,
                                    playerId: prev[m.id]?.playerId ?? "",
                                    eventType: e.target.value,
                                    minute: prev[m.id]?.minute ?? "45",
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-auto min-w-[150px]"
                            >
                              <option value="GOAL">{t.eventType.GOAL}</option>
                              <option value="PENALTY_GOAL">
                                {t.eventType.PENALTY_GOAL}
                              </option>
                              <option value="OWN_GOAL">
                                {t.eventType.OWN_GOAL}
                              </option>
                              <option value="YELLOW_CARD">
                                {t.eventType.YELLOW_CARD}
                              </option>
                              <option value="RED_CARD">
                                {t.eventType.RED_CARD}
                              </option>
                              <option value="ASSIST">{t.eventType.ASSIST}</option>
                            </Select>
                            <Input
                              type="number"
                              min={0}
                              max={150}
                              aria-label={t.common.minute}
                              value={eventDrafts[m.id]?.minute ?? "45"}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: draftTeamId,
                                    playerId: prev[m.id]?.playerId ?? "",
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: e.target.value,
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-20 text-center tabular-nums-mono"
                            />
                            <Input
                              aria-label={t.common.notes}
                              placeholder={t.organizer.eventNotePlaceholder}
                              value={eventDrafts[m.id]?.note ?? ""}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: draftTeamId,
                                    playerId: prev[m.id]?.playerId ?? "",
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: prev[m.id]?.minute ?? "45",
                                    note: e.target.value,
                                  },
                                }))
                              }
                              className="min-w-[160px] flex-1"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => {
                                const draft = eventDrafts[m.id] ?? {
                                  teamId: m.homeTeamId!,
                                  playerId: "",
                                  eventType: "GOAL",
                                  minute: "45",
                                  note: "",
                                };
                                apiCall(
                                  `/api/matches/${m.id}/events`,
                                  "POST",
                                  {
                                    teamId: draft.teamId,
                                    playerId: draft.playerId || null,
                                    eventType: draft.eventType,
                                    minute: Number(draft.minute),
                                    note: draft.note,
                                  },
                                  t.organizer.eventAdded
                                );
                              }}
                            >
                              {t.common.save}
                            </Button>
                          </div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* MARRA Standalone Matches & Accepted University Challenges */}
      <StandaloneMatchesPanel
        disciplines={disciplines}
        verifiedTeams={verifiedTeams}
        venues={venues}
        standaloneMatches={standaloneMatches}
        canScoreChallenges={canScoreChallenges}
        activeSeasonId={
          seasons.find((s) => s.isActive)?.id ?? seasons[0]?.id ?? null
        }
        locale={locale}
        t={t}
        onSuccess={(msg) => {
          setError(null);
          setNotice(msg);
        }}
        onError={(msg) => {
          setNotice(null);
          setError(msg);
        }}
      />

      <ConfirmDialog
        open={confirmCompleteOpen}
        title={t.organizer.completeConfirmTitle}
        description={
          selectedDetail
            ? `${selectedDetail.tournament.name} — ${t.organizer.completeConfirmDescription}`
            : t.organizer.completeConfirmDescription
        }
        confirmLabel={t.organizer.completeTournament}
        cancelLabel={t.common.cancel}
        variant="primary"
        busy={busy}
        onConfirm={handleConfirmComplete}
        onCancel={() => setConfirmCompleteOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === "DELETE_DRAFT"
            ? t.organizer.deleteDraftConfirmTitle
            : confirmAction?.type === "CANCEL_TOURNAMENT"
              ? t.organizer.cancelTournamentConfirmTitle
              : confirmAction?.type === "ARCHIVE_TOURNAMENT"
                ? t.organizer.archiveTournamentConfirmTitle
                : confirmAction?.type === "RESTORE_TOURNAMENT"
                  ? t.organizer.restoreTournamentConfirmTitle
                  : confirmAction?.type === "REMOVE_TEAM"
                    ? t.organizer.removeTeamConfirmTitle
                    : t.organizer.removeParticipantConfirmTitle
        }
        description={
          confirmAction?.type === "DELETE_DRAFT"
            ? `${selectedDetail?.tournament.name ?? ""} — ${t.organizer.deleteDraftConfirmDesc}`
            : confirmAction?.type === "CANCEL_TOURNAMENT"
              ? `${selectedDetail?.tournament.name ?? ""} — ${t.organizer.cancelTournamentConfirmDesc}`
              : confirmAction?.type === "ARCHIVE_TOURNAMENT"
                ? `${selectedDetail?.tournament.name ?? ""} — ${t.organizer.archiveTournamentConfirmDesc}`
                : confirmAction?.type === "RESTORE_TOURNAMENT"
                  ? `${selectedDetail?.tournament.name ?? ""} — ${t.organizer.restoreTournamentConfirmDesc}`
                  : confirmAction?.type === "REMOVE_TEAM"
                    ? `${confirmAction.teamName} — ${t.organizer.removeTeamConfirmDesc}`
                    : confirmAction?.type === "REMOVE_PARTICIPANT"
                      ? `${confirmAction.playerName} (${confirmAction.teamName}) — ${t.organizer.removeParticipantConfirmDesc}`
                      : ""
        }
        confirmLabel={
          confirmAction?.type === "DELETE_DRAFT"
            ? t.organizer.deleteDraft
            : confirmAction?.type === "CANCEL_TOURNAMENT"
              ? t.organizer.cancelTournament
              : confirmAction?.type === "ARCHIVE_TOURNAMENT"
                ? t.organizer.archiveTournament
                : confirmAction?.type === "RESTORE_TOURNAMENT"
                  ? t.organizer.restoreTournament
                  : confirmAction?.type === "REMOVE_TEAM"
                    ? t.organizer.removeFromTournament
                    : t.organizer.removeFromRoster
        }
        cancelLabel={t.common.cancel}
        variant={
          confirmAction?.type === "RESTORE_TOURNAMENT" ||
          confirmAction?.type === "ARCHIVE_TOURNAMENT"
            ? "primary"
            : "danger"
        }
        busy={busy}
        onConfirm={handleConfirmLifecycleOrRemoval}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
