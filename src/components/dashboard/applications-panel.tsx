"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import type { EntryStatus } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { EntryStatusBadge } from "@/components/league/status-badges";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

interface EntryRow {
  id: string;
  tournament_id: string;
  tournament_name: string;
  team_name: string;
  status: EntryStatus;
  review_notes: string | null;
}

export function ApplicationsPanel({
  teams,
  players,
  openTournaments,
  entries,
  t,
}: {
  teams: { id: string; name: string; short_code: string }[];
  players: {
    id: string;
    primary_team_id: string | null;
    full_name: string;
    jersey_number: number | null;
  }[];
  openTournaments: {
    id: string;
    name: string;
    min_roster_size: number;
    max_roster_size: number;
  }[];
  entries: EntryRow[];
  t: Dictionary;
}) {
  const router = useRouter();
  const [tournamentId, setTournamentId] = useState(openTournaments[0]?.id ?? "");
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const teamFilteredPlayers = players.filter(
    (p) => !teamId || !p.primary_team_id || p.primary_team_id === teamId
  );
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>(() =>
    teamFilteredPlayers.map((p) => p.id)
  );
  const [withdrawTarget, setWithdrawTarget] = useState<EntryRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedTournament = openTournaments.find((tr) => tr.id === tournamentId);

  function handleTeamChange(nextTeamId: string) {
    setTeamId(nextTeamId);
    setSelectedPlayers(
      players
        .filter((p) => !nextTeamId || !p.primary_team_id || p.primary_team_id === nextTeamId)
        .map((p) => p.id)
    );
  }

  function togglePlayer(id: string) {
    setSelectedPlayers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!tournamentId || !teamId) {
      setError("Select a tournament and team");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          playerIds: selectedPlayers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Application failed");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmWithdraw() {
    if (!withdrawTarget) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(
        `/api/tournaments/${withdrawTarget.tournament_id}/entries/${withdrawTarget.id}/withdraw`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not withdraw application");
        return;
      }
      setWithdrawTarget(null);
      setNotice(t.dashboard.entryWithdrawn);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6"
      >
        <h2 className="font-display text-xl font-bold text-foreground">
          {t.dashboard.applyTournamentTitle}
        </h2>

        {error ? (
          <div
            role="alert"
            className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
          >
            {error}
          </div>
        ) : null}

        {notice ? (
          <div
            role="status"
            className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]"
          >
            {notice}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t.nav.tournaments} htmlFor="app-tournament" required>
            <Select
              id="app-tournament"
              value={tournamentId}
              onChange={(e) => setTournamentId(e.target.value)}
            >
              {openTournaments.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                openTournaments.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.name} ({tr.min_roster_size}–{tr.max_roster_size})
                  </option>
                ))
              )}
            </Select>
          </Field>

          <Field label={t.nav.teams} htmlFor="app-team" required>
            <Select
              id="app-team"
              value={teamId}
              onChange={(e) => handleTeamChange(e.target.value)}
            >
              {teams.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                teams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name}
                  </option>
                ))
              )}
            </Select>
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2 border-0 p-0">
          <legend className="text-sm font-medium text-muted-foreground">
            {t.tournamentsPage.rosterLimits}:{" "}
            <span className="tabular-nums-mono font-bold text-foreground">
              {selectedPlayers.length}
            </span>
            {selectedTournament
              ? ` (${selectedTournament.min_roster_size}–${selectedTournament.max_roster_size})`
              : ""}
          </legend>

          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {players.map((p) => (
              <label
                key={p.id}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                <input
                  type="checkbox"
                  checked={selectedPlayers.includes(p.id)}
                  onChange={() => togglePlayer(p.id)}
                  className="size-4 accent-[var(--color-accent)]"
                />
                <span className="tabular-nums-mono text-xs text-subtle-foreground">
                  {p.jersey_number ?? "-"}
                </span>
                <span className="truncate">{p.full_name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <Button
            type="submit"
            disabled={
              busy || openTournaments.length === 0 || teams.length === 0
            }
          >
            {busy ? t.common.loading : t.common.submit}
          </Button>
        </div>
      </form>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {t.dashboard.applicationsTab}
        </h2>
        {entries.length === 0 ? (
          <p className="text-muted-foreground">{t.common.noData}</p>
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.nav.tournaments}</DataTh>
                  <DataTh>{t.nav.teams}</DataTh>
                  <DataTh>{t.tournamentsPage.statusFilter}</DataTh>
                  <DataTh>{t.common.notes}</DataTh>
                  <DataTh align="right">{t.common.actions}</DataTh>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <DataTd className="font-medium text-foreground">
                      {entry.tournament_name}
                    </DataTd>
                    <DataTd className="text-muted-foreground">
                      {entry.team_name}
                    </DataTd>
                    <DataTd>
                      <EntryStatusBadge status={entry.status} t={t} />
                    </DataTd>
                    <DataTd className="text-sm text-subtle-foreground">
                      {entry.review_notes ?? "-"}
                    </DataTd>
                    <DataTd align="right">
                      {entry.status === "PENDING" ? (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() => setWithdrawTarget(entry)}
                        >
                          {t.dashboard.withdrawEntry}
                        </Button>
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
      </section>

      <ConfirmDialog
        open={withdrawTarget !== null}
        title={t.dashboard.withdrawEntryTitle}
        description={
          withdrawTarget
            ? `${withdrawTarget.tournament_name} (${withdrawTarget.team_name}) — ${t.dashboard.withdrawEntryDescription}`
            : t.dashboard.withdrawEntryDescription
        }
        confirmLabel={t.dashboard.withdrawEntry}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmWithdraw}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
}
