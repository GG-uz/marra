"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import type {
  MatchStage,
  MatchSummary,
  TournamentFormat,
  TournamentStatus,
} from "@/types/domain";
import type {
  GroupWithStandings,
  SeasonRecord,
  TournamentListItem,
  VenueRecord,
} from "@/lib/db/queries";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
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
}

export function OrganizerConsole({
  tournaments,
  selectedDetail,
  seasons,
  venues,
  t,
}: {
  tournaments: TournamentListItem[];
  selectedDetail: SelectedTournamentPayload | null;
  seasons: SeasonRecord[];
  venues: VenueRecord[];
  t: Dictionary;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Create tournament state
  const [newName, setNewName] = useState("");
  const [seasonId, setSeasonId] = useState(seasons[0]?.id ?? "");
  const [format, setFormat] = useState<TournamentFormat>("GROUP_AND_KNOCKOUT");
  const [maxTeams, setMaxTeams] = useState("16");
  const [minRoster, setMinRoster] = useState("5");
  const [rulesRu, setRulesRu] = useState("");

  // Create group state
  const [groupCode, setGroupCode] = useState("A");
  const [groupName, setGroupName] = useState("Группа A");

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
  const [roundName, setRoundName] = useState("Тур 1");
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
    Record<string, { home: string; away: string; penH: string; penA: string }>
  >({});
  const [eventDrafts, setEventDrafts] = useState<
    Record<string, { teamId: string; eventType: string; minute: string; note: string }>
  >({});

  async function apiCall(
    url: string,
    method: "POST" | "PATCH" | "PUT",
    payload?: unknown,
    successText?: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Operation failed");
        return null;
      }
      if (successText) setNotice(successText);
      router.refresh();
      return data;
    } catch {
      setError("Network error");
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
        sportSlug: "football",
        name: newName,
        format,
        status: "REGISTRATION_OPEN",
        maxTeams: Number(maxTeams),
        minRosterSize: Number(minRoster),
        maxRosterSize: 22,
        rulesRu,
      },
      "Турнир создан"
    );
    if (res?.tournament?.id) {
      setNewName("");
      router.push(`/organizer?tournament=${res.tournament.id}`);
    }
  }

  const approvedEntries =
    selectedDetail?.entries.filter((e) => e.status === "APPROVED") ?? [];

  return (
    <div className="flex flex-col gap-10">
      {error ? (
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]">
          {notice}
        </div>
      ) : null}

      {/* Managed Tournaments Selector + Create Tournament */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="flex flex-col gap-4 lg:col-span-7">
          <h2 className="font-display text-2xl font-bold text-foreground">
            {t.nav.tournaments} ({tournaments.length})
          </h2>
          {tournaments.length === 0 ? (
            <p className="text-muted-foreground">{t.common.noData}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {tournaments.map((trn) => {
                const isSelected = selectedDetail?.tournament.id === trn.id;
                return (
                  <Link
                    key={trn.id}
                    href={`/organizer?tournament=${trn.id}`}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border p-4 transition-colors duration-[120ms] ${
                      isSelected
                        ? "border-primary bg-surface-raised"
                        : "border-border bg-surface hover:border-border-strong"
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="font-display text-lg font-bold text-foreground">
                        {trn.name}
                      </span>
                      <span className="text-sm text-subtle-foreground">
                        {trn.seasonName} / {t.tournamentFormat[trn.format]}
                      </span>
                    </div>
                    <TournamentStatusBadge status={trn.status} t={t} />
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
          <Field label="Название турнира" htmlFor="org-trn-name" required>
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
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t.tournamentsPage.formatLabel} htmlFor="org-format">
              <Select
                id="org-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as TournamentFormat)}
              >
                <option value="GROUP_AND_KNOCKOUT">
                  {t.tournamentFormat.GROUP_AND_KNOCKOUT}
                </option>
                <option value="LEAGUE">{t.tournamentFormat.LEAGUE}</option>
                <option value="KNOCKOUT">{t.tournamentFormat.KNOCKOUT}</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Макс. команд" htmlFor="org-max-teams">
              <Input
                id="org-max-teams"
                type="number"
                min={2}
                max={64}
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
              />
            </Field>
            <Field label="Мин. игроков" htmlFor="org-min-roster">
              <Input
                id="org-min-roster"
                type="number"
                min={1}
                max={30}
                value={minRoster}
                onChange={(e) => setMinRoster(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Регламент" htmlFor="org-rules">
            <Textarea
              id="org-rules"
              value={rulesRu}
              onChange={(e) => setRulesRu(e.target.value)}
            />
          </Field>
          <Button type="submit" disabled={busy || seasons.length === 0}>
            {t.common.create}
          </Button>
        </form>
      </div>

      {/* Selected Tournament Operations */}
      {selectedDetail ? (
        <div className="flex flex-col gap-10 border-t border-border pt-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-3xl font-bold text-foreground">
                {selectedDetail.tournament.name}
              </h2>
              <Link
                href={`/tournaments/${selectedDetail.tournament.id}`}
                className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Открыть публичную страницу турнира
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {selectedDetail.tournament.status !== "COMPLETED" ? (
                <>
                  <Select
                    aria-label="Status"
                    value={selectedDetail.tournament.status}
                    onChange={(e) =>
                      apiCall(
                        `/api/tournaments/${selectedDetail.tournament.id}`,
                        "PATCH",
                        { status: e.target.value as TournamentStatus },
                        "Статус обновлён"
                      )
                    }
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

                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() =>
                      apiCall(
                        `/api/tournaments/${selectedDetail.tournament.id}/complete`,
                        "POST",
                        {},
                        "Турнир завершён, рейтинговые очки начислены"
                      )
                    }
                  >
                    {t.organizer.completeTournament}
                  </Button>
                </>
              ) : (
                <TournamentStatusBadge status="COMPLETED" t={t} />
              )}
            </div>
          </div>

          {/* 1. Tournament Entries Review */}
          <section className="flex flex-col gap-4">
            <h3 className="font-display text-2xl font-bold text-foreground">
              {t.organizer.entriesSection} ({selectedDetail.entries.length})
            </h3>
            {selectedDetail.entries.length === 0 ? (
              <p className="text-muted-foreground">{t.common.noData}</p>
            ) : (
              <DataTableWrap>
                <DataTable>
                  <thead>
                    <tr>
                      <DataTh>{t.nav.teams}</DataTh>
                      <DataTh>{t.nav.banks}</DataTh>
                      <DataTh align="right">{t.tournamentsPage.rosterLimits}</DataTh>
                      <DataTh>{t.tournamentsPage.statusFilter}</DataTh>
                      <DataTh align="right">Действие</DataTh>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDetail.entries.map((entry) => (
                      <tr key={entry.id}>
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
                        <DataTd align="right">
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
                                    { decision: "APPROVED" },
                                    "Команда одобрена"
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
                                    { decision: "REJECTED" },
                                    "Заявка отклонена"
                                  )
                                }
                              >
                                {t.common.reject}
                              </Button>
                            ) : null}
                          </div>
                        </DataTd>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </DataTableWrap>
            )}
          </section>

          {/* 2. Groups & Team Assignment */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                apiCall(
                  `/api/tournaments/${selectedDetail.tournament.id}/groups`,
                  "POST",
                  { code: groupCode, name: groupName, advancingCount: 2 },
                  "Группа добавлена"
                );
              }}
              className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5"
            >
              <h3 className="font-display text-xl font-bold text-foreground">
                {t.organizer.groupsSection}
              </h3>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Код" htmlFor="grp-code">
                  <Input
                    id="grp-code"
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                    maxLength={6}
                    required
                  />
                </Field>
                <Field label="Название" htmlFor="grp-name" className="col-span-2">
                  <Input
                    id="grp-name"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    required
                  />
                </Field>
              </div>
              <Button type="submit" variant="secondary" disabled={busy}>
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
                  "Команда добавлена в группу"
                );
              }}
              className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-5"
            >
              <h3 className="font-display text-xl font-bold text-foreground">
                Распределить команду в группу
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Группа" htmlFor="asgn-group">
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
                disabled={
                  busy ||
                  selectedDetail.groups.length === 0 ||
                  approvedEntries.length === 0
                }
              >
                {t.common.save}
              </Button>
            </form>
          </section>

          {/* 3. Schedule New Match */}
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
                "Матч добавлен в расписание"
              );
            }}
            className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
          >
            <h3 className="font-display text-xl font-bold text-foreground">
              Запланировать матч
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Стадия" htmlFor="m-stage">
                <Select
                  id="m-stage"
                  value={matchStage}
                  onChange={(e) => setMatchStage(e.target.value as MatchStage)}
                >
                  {(
                    [
                      "GROUP",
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
              <Field label="Тур / Раунд" htmlFor="m-round">
                <Input
                  id="m-round"
                  value={roundName}
                  onChange={(e) => setRoundName(e.target.value)}
                  required
                />
              </Field>
              {matchStage === "GROUP" ? (
                <Field label="Группа" htmlFor="m-group">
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
                <Field label="Следующий матч сетки" htmlFor="m-next">
                  <Select
                    id="m-next"
                    value={nextMatchId}
                    onChange={(e) => setNextMatchId(e.target.value)}
                  >
                    <option value="">Нет</option>
                    {selectedDetail.matches
                      .filter((m) => m.stage !== "GROUP")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          #{m.matchNumber} {m.roundName}
                        </option>
                      ))}
                  </Select>
                </Field>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <Field label="Хозяева" htmlFor="m-home">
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
              <Field label="Гости" htmlFor="m-away">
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
                      {v.name} ({v.city})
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
                  <Field label="Слот победителя" htmlFor="m-next-slot">
                    <Select
                      id="m-next-slot"
                      value={nextMatchSlot}
                      onChange={(e) =>
                        setNextMatchSlot(e.target.value as "HOME" | "AWAY")
                      }
                    >
                      <option value="HOME">HOME</option>
                      <option value="AWAY">AWAY</option>
                    </Select>
                  </Field>
                ) : null}
                <Field label="Матч для проигравшего (3-е место)" htmlFor="m-loser-next">
                  <Select
                    id="m-loser-next"
                    value={loserNextMatchId}
                    onChange={(e) => setLoserNextMatchId(e.target.value)}
                  >
                    <option value="">Нет</option>
                    {selectedDetail.matches
                      .filter((m) => m.stage === "THIRD_PLACE")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          #{m.matchNumber} {m.roundName}
                        </option>
                      ))}
                  </Select>
                </Field>
                {loserNextMatchId ? (
                  <Field label="Слот проигравшего" htmlFor="m-loser-slot">
                    <Select
                      id="m-loser-slot"
                      value={loserNextMatchSlot}
                      onChange={(e) =>
                        setLoserNextMatchSlot(e.target.value as "HOME" | "AWAY")
                      }
                    >
                      <option value="HOME">HOME</option>
                      <option value="AWAY">AWAY</option>
                    </Select>
                  </Field>
                ) : null}
              </div>
            ) : null}

            <div>
              <Button type="submit" variant="secondary" disabled={busy}>
                {t.common.create}
              </Button>
            </div>
          </form>

          {/* Unresolved Group Tie-Breaker Controls */}
          {selectedDetail.tournament.status !== "COMPLETED" &&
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
                              "Порядок при равенстве утверждён"
                            )
                          }
                        >
                          Выше: {tied[0]?.teamName}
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
                                "Порядок при равенстве утверждён"
                              )
                            }
                          >
                            Выше: {reversed[0].teamName}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
            </section>
          ) : null}

          {/* 4. Matches Result & Status Management */}
          <section className="flex flex-col gap-4">
            <h3 className="font-display text-2xl font-bold text-foreground">
              {t.organizer.matchesSection} ({selectedDetail.matches.length})
            </h3>

            {selectedDetail.matches.length === 0 ? (
              <p className="text-muted-foreground">{t.common.noData}</p>
            ) : (
              <div className="flex flex-col gap-3">
                {selectedDetail.matches.map((m) => {
                  const sc = scores[m.id] ?? {
                    home: m.homeScore !== null ? String(m.homeScore) : "0",
                    away: m.awayScore !== null ? String(m.awayScore) : "0",
                    penH: m.homePenalties !== null ? String(m.homePenalties) : "",
                    penA: m.awayPenalties !== null ? String(m.awayPenalties) : "",
                  };
                  const isKnockout = m.stage !== "GROUP";

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <MatchStatusBadge status={m.status} t={t} />
                          <span className="text-xs text-subtle-foreground">
                            {t.matchStage[m.stage]} / {m.roundName}
                          </span>
                        </div>
                        <span className="font-semibold text-foreground">
                          {m.homeTeamName ?? m.homePlaceholder ?? t.common.tba}{" "}
                          vs{" "}
                          {m.awayTeamName ?? m.awayPlaceholder ?? t.common.tba}
                        </span>
                      </div>

                      {selectedDetail.tournament.status !== "COMPLETED" &&
                      m.homeTeamId &&
                      m.awayTeamId ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {m.status !== "LIVE" && m.status !== "FINISHED" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                apiCall(
                                  `/api/matches/${m.id}/status`,
                                  "PATCH",
                                  { status: "LIVE" },
                                  "Матч переведён в LIVE"
                                )
                              }
                            >
                              {t.organizer.setLive}
                            </Button>
                          ) : null}

                          <Input
                            type="number"
                            min={0}
                            max={50}
                            aria-label="Home score"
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
                            aria-label="Away score"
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
                                Пен:
                              </span>
                              <Input
                                type="number"
                                min={0}
                                max={30}
                                placeholder="П1"
                                aria-label="Home penalties"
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
                                placeholder="П2"
                                aria-label="Away penalties"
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

                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              apiCall(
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
                                },
                                "Результат подтверждён, таблицы обновлены"
                              )
                            }
                          >
                            {t.organizer.confirmResult}
                          </Button>
                        </div>
                      ) : null}
                      </div>
                      {selectedDetail.tournament.status !== "COMPLETED" &&
                      m.homeTeamId &&
                      m.awayTeamId ? (
                        <details className="w-full border-t border-border/60 pt-3">
                          <summary className="cursor-pointer text-xs font-medium text-subtle-foreground hover:text-foreground">
                            + Добавить событие матча (гол / карточка)
                          </summary>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Select
                              aria-label="Event team"
                              value={eventDrafts[m.id]?.teamId ?? m.homeTeamId}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: e.target.value,
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: prev[m.id]?.minute ?? "45",
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-auto min-w-[140px]"
                            >
                              <option value={m.homeTeamId}>
                                {m.homeTeamName ?? "Home"}
                              </option>
                              <option value={m.awayTeamId}>
                                {m.awayTeamName ?? "Away"}
                              </option>
                            </Select>
                            <Select
                              aria-label="Event type"
                              value={eventDrafts[m.id]?.eventType ?? "GOAL"}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: prev[m.id]?.teamId ?? m.homeTeamId!,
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
                            </Select>
                            <Input
                              type="number"
                              min={0}
                              max={150}
                              aria-label="Minute"
                              value={eventDrafts[m.id]?.minute ?? "45"}
                              onChange={(e) =>
                                setEventDrafts((prev) => ({
                                  ...prev,
                                  [m.id]: {
                                    teamId: prev[m.id]?.teamId ?? m.homeTeamId!,
                                    eventType: prev[m.id]?.eventType ?? "GOAL",
                                    minute: e.target.value,
                                    note: prev[m.id]?.note ?? "",
                                  },
                                }))
                              }
                              className="w-20 text-center tabular-nums-mono"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => {
                                const draft = eventDrafts[m.id] ?? {
                                  teamId: m.homeTeamId!,
                                  eventType: "GOAL",
                                  minute: "45",
                                  note: "",
                                };
                                apiCall(
                                  `/api/matches/${m.id}/events`,
                                  "POST",
                                  {
                                    teamId: draft.teamId,
                                    eventType: draft.eventType,
                                    minute: Number(draft.minute),
                                    note: draft.note,
                                  },
                                  "Событие матча добавлено"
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
    </div>
  );
}
