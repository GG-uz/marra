"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import type { PlayerPosition } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";

export function TeamsPanel({
  teams,
  players,
  t,
}: {
  teams: {
    id: string;
    name: string;
    short_code: string;
    sport_slug: string;
    captain_name: string | null;
    coach_name: string | null;
  }[];
  players: {
    id: string;
    primary_team_id: string | null;
    full_name: string;
    position: PlayerPosition;
    jersey_number: number | null;
    birth_year: number | null;
  }[];
  t: Dictionary;
}) {
  const router = useRouter();
  const [teamName, setTeamName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [captainName, setCaptainName] = useState("");

  const [selectedTeamId, setSelectedTeamId] = useState(teams[0]?.id ?? "");
  const [playerName, setPlayerName] = useState("");
  const [position, setPosition] = useState<PlayerPosition>("MIDFIELDER");
  const [jerseyNumber, setJerseyNumber] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sportSlug: "football",
          name: teamName,
          shortCode,
          captainName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create team");
        return;
      }
      setTeamName("");
      setShortCode("");
      setCaptainName("");
      if (!selectedTeamId && data.team?.id) {
        setSelectedTeamId(data.team.id);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPlayer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const targetTeam = selectedTeamId || teams[0]?.id;
    if (!targetTeam) {
      setError("Create a team first");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: targetTeam,
          fullName: playerName,
          position,
          jerseyNumber: jerseyNumber ? Number(jerseyNumber) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not add player");
        return;
      }
      setPlayerName("");
      setJerseyNumber("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const teamNameById = new Map(teams.map((tm) => [tm.id, tm.name]));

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreateTeam}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.dashboard.createTeamTitle}
          </h2>
          <Field label="Название команды / Jamoa nomi" htmlFor="team-name" required>
            <Input
              id="team-name"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Код (2–6 символов)" htmlFor="team-code" required>
              <Input
                id="team-code"
                required
                maxLength={6}
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value.toUpperCase())}
              />
            </Field>
            <Field label="Капитан / Sardor" htmlFor="team-captain">
              <Input
                id="team-captain"
                value={captainName}
                onChange={(e) => setCaptainName(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>
            {t.common.create}
          </Button>
        </form>

        <form
          onSubmit={handleAddPlayer}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.dashboard.addPlayerTitle}
          </h2>
          <Field label={t.nav.teams} htmlFor="player-team" required>
            <Select
              id="player-team"
              value={selectedTeamId || teams[0]?.id || ""}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              required
            >
              {teams.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                teams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name} ({tm.short_code})
                  </option>
                ))
              )}
            </Select>
          </Field>
          <Field label="ФИО игрока / O'yinchi F.I.Sh." htmlFor="player-name" required>
            <Input
              id="player-name"
              required
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Позиция / Pozitsiya" htmlFor="player-pos">
              <Select
                id="player-pos"
                value={position}
                onChange={(e) => setPosition(e.target.value as PlayerPosition)}
              >
                {(
                  [
                    "GOALKEEPER",
                    "DEFENDER",
                    "MIDFIELDER",
                    "FORWARD",
                    "UNIVERSAL",
                  ] as const
                ).map((pos) => (
                  <option key={pos} value={pos}>
                    {t.positions[pos]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Номер (1–99)" htmlFor="player-num">
              <Input
                id="player-num"
                type="number"
                min={1}
                max={99}
                value={jerseyNumber}
                onChange={(e) => setJerseyNumber(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" variant="secondary" disabled={busy || teams.length === 0}>
            {t.common.create}
          </Button>
        </form>
      </div>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold text-foreground">
          {t.dashboard.teamsTab} ({players.length})
        </h2>
        {players.length === 0 ? (
          <p className="text-muted-foreground">{t.common.noData}</p>
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh className="w-16">#</DataTh>
                  <DataTh>ФИО / F.I.Sh.</DataTh>
                  <DataTh>{t.nav.teams}</DataTh>
                  <DataTh>Позиция</DataTh>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => (
                  <tr key={p.id}>
                    <DataTd className="tabular-nums-mono font-bold">
                      {p.jersey_number ?? "-"}
                    </DataTd>
                    <DataTd className="font-medium text-foreground">
                      {p.full_name}
                    </DataTd>
                    <DataTd className="text-muted-foreground">
                      {p.primary_team_id
                        ? teamNameById.get(p.primary_team_id) ?? "-"
                        : "-"}
                    </DataTd>
                    <DataTd className="text-muted-foreground">
                      {t.positions[p.position]}
                    </DataTd>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </DataTableWrap>
        )}
      </section>
    </div>
  );
}
