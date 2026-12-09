"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import type { EntryStatus } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { EntryStatusBadge } from "@/components/league/status-badges";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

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
  teams: { id: string; name: string; short_code: string; sport_id: string }[];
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
    sport_id: string;
  }[];
  entries: EntryRow[];
  t: Dictionary;
}) {
  const router = useRouter();
  const [tournamentId, setTournamentId] = useState(openTournaments[0]?.id ?? "");
  // Only teams of the selected tournament's sport can enter it.
  const teamsForTournament = (nextTournamentId: string) => {
    const sportId = openTournaments.find((tr) => tr.id === nextTournamentId)?.sport_id;
    return sportId ? teams.filter((tm) => tm.sport_id === sportId) : teams;
  };
  const eligibleTeams = teamsForTournament(tournamentId);
  const [teamId, setTeamId] = useState(eligibleTeams[0]?.id ?? "");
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
  const [playersConsent, setPlayersConsent] = useState(false);

  const selectedTournament = openTournaments.find((tr) => tr.id === tournamentId);
  const activeSelectedPlayers = selectedPlayers.filter((id) =>
    teamFilteredPlayers.some((p) => p.id === id)
  );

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
      setError(t.dashboard.selectTournamentAndTeam);
      return;
    }
    if (
      selectedTournament &&
      (activeSelectedPlayers.length < selectedTournament.min_roster_size ||
        activeSelectedPlayers.length > selectedTournament.max_roster_size)
    ) {
      setError(
        `${t.dashboard.rosterRangeError} (${selectedTournament.min_roster_size}–${selectedTournament.max_roster_size})`
      );
      return;
    }
    if (!playersConsent) {
      setError(t.dashboard.playersConsentRequired);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/entries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          playerIds: activeSelectedPlayers,
          playersConsent: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setNotice(t.dashboard.entrySubmitted);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setWithdrawTarget(null);
      setNotice(t.dashboard.entryWithdrawn);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t.dashboard.tournamentLabel} htmlFor="app-tournament" required>
            <Select
              id="app-tournament"
              value={tournamentId}
              onChange={(e) => {
                const nextTournamentId = e.target.value;
                setTournamentId(nextTournamentId);
                const nextTeams = teamsForTournament(nextTournamentId);
                if (!nextTeams.some((tm) => tm.id === teamId)) {
                  handleTeamChange(nextTeams[0]?.id ?? "");
                }
              }}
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

          <Field label={t.dashboard.teamLabel} htmlFor="app-team" required>
            <Select
              id="app-team"
              value={teamId}
              onChange={(e) => handleTeamChange(e.target.value)}
            >
              {eligibleTeams.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                eligibleTeams.map((tm) => (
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
              {activeSelectedPlayers.length}
            </span>
            {selectedTournament
              ? ` (${selectedTournament.min_roster_size}–${selectedTournament.max_roster_size})`
              : ""}
          </legend>

          {teamFilteredPlayers.length === 0 ? (
            <p className="mt-2 text-sm text-subtle-foreground">
              {t.dashboard.noTeamPlayers}
            </p>
          ) : (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {teamFilteredPlayers.map((p) => {
                const checked = activeSelectedPlayers.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-sm text-foreground transition-colors duration-[200ms] ${
                      checked
                        ? "border-primary/50 bg-primary/[0.06]"
                        : "border-border bg-background hover:border-border-strong hover:bg-surface-raised/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePlayer(p.id)}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    <span className="tabular-nums-mono text-xs text-subtle-foreground">
                      {p.jersey_number ?? "-"}
                    </span>
                    <span className="truncate">{p.full_name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        <label
          htmlFor="entry-players-consent"
          className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] border border-border bg-background/60 p-3.5 text-sm leading-snug text-muted-foreground transition-colors hover:border-border-strong"
        >
          <input
            id="entry-players-consent"
            type="checkbox"
            required
            checked={playersConsent}
            onChange={(e) => setPlayersConsent(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
          />
          <span>
            {t.dashboard.playersConsentLabel}{" "}
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              {t.dashboard.playersConsentPolicy}
            </Link>
          </span>
        </label>

        <div>
          <Button
            type="submit"
            loading={busy}
            disabled={openTournaments.length === 0 || eligibleTeams.length === 0}
          >
            {busy ? t.common.loading : t.common.submit}
          </Button>
        </div>
      </form>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
          {t.dashboard.applicationsTab} ({entries.length})
        </h2>
        {entries.length === 0 ? (
          <EmptyState message={t.common.noData} />
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh>{t.nav.tournaments}</DataTh>
                  <DataTh className="hidden sm:table-cell">{t.nav.teams}</DataTh>
                  <DataTh>{t.tournamentsPage.statusFilter}</DataTh>
                  <DataTh className="hidden md:table-cell">{t.common.notes}</DataTh>
                  <DataTh align="right">{t.common.actions}</DataTh>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="bsl-row-interactive hover-lift-row">
                    <DataTd className="font-medium text-foreground">
                      <div className="flex flex-col gap-0.5">
                        <span className="leading-snug">{entry.tournament_name}</span>
                        <span className="text-xs text-subtle-foreground sm:hidden">
                          {entry.team_name}
                        </span>
                        {entry.review_notes ? (
                          <span className="text-xs text-subtle-foreground md:hidden">
                            {entry.review_notes}
                          </span>
                        ) : null}
                      </div>
                    </DataTd>
                    <DataTd className="hidden text-muted-foreground sm:table-cell">
                      {entry.team_name}
                    </DataTd>
                    <DataTd>
                      <EntryStatusBadge status={entry.status} t={t} />
                    </DataTd>
                    <DataTd className="hidden text-sm text-subtle-foreground md:table-cell">
                      {entry.review_notes ?? "—"}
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
