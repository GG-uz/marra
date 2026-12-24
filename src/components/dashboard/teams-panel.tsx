"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, ShieldCheck } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type {
  DisciplineRecord,
  OrganizationType,
  PlayerPosition,
} from "@/types/domain";
import { isSafeHttpsUrl } from "@/lib/validation/schemas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import {
  DataTable,
  DataTableWrap,
  DataTd,
  DataTh,
} from "@/components/ui/table";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

const POSITIONS = [
  "GOALKEEPER",
  "DEFENDER",
  "MIDFIELDER",
  "FORWARD",
  "UNIVERSAL",
] as const;

interface PlayerRow {
  id: string;
  primary_team_id: string | null;
  full_name: string;
  position: PlayerPosition;
  jersey_number: number | null;
  birth_year: number | null;
  hemis_student_id: string | null;
  hemis_certificate_url: string | null;
  hemis_verified_at: string | null;
  school_class?: string | null;
}

export function TeamsPanel({
  teams,
  players,
  disciplines = [],
  organizationType,
  locale = "ru",
  t,
}: {
  teams: {
    id: string;
    name: string;
    short_code: string;
    sport_slug: string;
    sport_name_ru?: string;
    sport_name_uz?: string;
    captain_name: string | null;
    coach_name: string | null;
  }[];
  players: PlayerRow[];
  disciplines?: DisciplineRecord[];
  organizationType: OrganizationType;
  locale?: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const showHemis = organizationType === "UNIVERSITY";
  // Pupils: full name + class only, with the parents' consent confirmed.
  const isSchool = organizationType === "SCHOOL";
  const defaultSportSlug =
    disciplines.find((d) => d.slug === "football")?.slug ??
    disciplines[0]?.slug ??
    "football";
  const [teamSportSlug, setTeamSportSlug] = useState(defaultSportSlug);
  const [teamName, setTeamName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [captainName, setCaptainName] = useState("");

  const [selectedTeamId, setSelectedTeamId] = useState(teams[0]?.id ?? "");
  const [playerName, setPlayerName] = useState("");
  const [position, setPosition] = useState<PlayerPosition>("MIDFIELDER");
  const [jerseyNumber, setJerseyNumber] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [schoolClass, setSchoolClass] = useState("");
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [hemisStudentId, setHemisStudentId] = useState("");
  const [hemisCertificateUrl, setHemisCertificateUrl] = useState("");

  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editPosition, setEditPosition] = useState<PlayerPosition>("MIDFIELDER");
  const [editJersey, setEditJersey] = useState("");
  const [editBirthYear, setEditBirthYear] = useState("");
  const [editSchoolClass, setEditSchoolClass] = useState("");
  const [editHemisStudentId, setEditHemisStudentId] = useState("");
  const [editHemisCertificateUrl, setEditHemisCertificateUrl] = useState("");

  const [archiveTarget, setArchiveTarget] = useState<PlayerRow | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch("/api/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sportSlug: teamSportSlug || "football",
          name: teamName,
          shortCode,
          captainName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setTeamName("");
      setShortCode("");
      setCaptainName("");
      if (!selectedTeamId && data.team?.id) {
        setSelectedTeamId(data.team.id);
      }
      setNotice(t.dashboard.teamCreated);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPlayer(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const targetTeam = selectedTeamId || teams[0]?.id;
    if (!targetTeam) {
      setError(t.dashboard.createTeamFirst);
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
          birthYear: !isSchool && birthYear ? Number(birthYear) : null,
          hemisStudentId: showHemis ? hemisStudentId.trim() || null : null,
          hemisCertificateUrl: showHemis
            ? hemisCertificateUrl.trim() || null
            : null,
          ...(isSchool
            ? { schoolClass: schoolClass.trim(), guardianConsent }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          localizeApiError(data, t, t.common.actionFailed)
        );
        return;
      }
      setPlayerName("");
      setJerseyNumber("");
      setBirthYear("");
      setSchoolClass("");
      setGuardianConsent(false);
      setHemisStudentId("");
      setHemisCertificateUrl("");
      setNotice(t.dashboard.playerAdded);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  function startEditPlayer(player: PlayerRow) {
    setError(null);
    setNotice(null);
    setEditingPlayerId(player.id);
    setEditFullName(player.full_name);
    setEditPosition(player.position);
    setEditJersey(
      player.jersey_number != null ? String(player.jersey_number) : ""
    );
    setEditBirthYear(
      player.birth_year != null ? String(player.birth_year) : ""
    );
    setEditSchoolClass(player.school_class ?? "");
    setEditHemisStudentId(player.hemis_student_id ?? "");
    setEditHemisCertificateUrl(player.hemis_certificate_url ?? "");
  }

  async function handleSavePlayer(playerId: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/players/${playerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editFullName,
          position: editPosition,
          jerseyNumber: editJersey.trim() ? Number(editJersey) : null,
          birthYear:
            !isSchool && editBirthYear.trim() ? Number(editBirthYear) : null,
          hemisStudentId: showHemis ? editHemisStudentId.trim() || null : null,
          hemisCertificateUrl: showHemis
            ? editHemisCertificateUrl.trim() || null
            : null,
          ...(isSchool && editSchoolClass.trim()
            ? { schoolClass: editSchoolClass.trim() }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          localizeApiError(data, t, t.common.actionFailed)
        );
        return;
      }
      setEditingPlayerId(null);
      setNotice(t.dashboard.playerUpdated);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/players/${archiveTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      if (editingPlayerId === archiveTarget.id) {
        setEditingPlayerId(null);
      }
      setArchiveTarget(null);
      setNotice(t.dashboard.playerArchived);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  const teamNameById = new Map(teams.map((tm) => [tm.id, tm.name]));
  const emptyTeams = teams.filter(
    (tm) => !players.some((p) => p.primary_team_id === tm.id)
  );

  return (
    <div className="flex flex-col gap-10">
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreateTeam}
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
        >
          <h2 className="font-display text-xl font-bold text-foreground">
            {t.dashboard.createTeamTitle}
          </h2>
          {disciplines.length > 0 ? (
            <Field
              label={t.marra.ops.hemis.disciplineLabel}
              htmlFor="team-discipline"
              required
            >
              <Select
                id="team-discipline"
                value={teamSportSlug}
                onChange={(e) => setTeamSportSlug(e.target.value)}
                required
              >
                {disciplines.map((d) => (
                  <option key={d.id} value={d.slug}>
                    {locale === "uz" ? d.nameUz : d.nameRu} (
                    {t.marra.categories[d.category]})
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={t.dashboard.teamNameLabel} htmlFor="team-name" required>
            <Input
              id="team-name"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label={t.dashboard.teamCodeLabel}
              htmlFor="team-code"
              required
            >
              <Input
                id="team-code"
                required
                maxLength={6}
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value.toUpperCase())}
              />
            </Field>
            {isSchool ? null : (
              <Field label={t.dashboard.captainLabel} htmlFor="team-captain">
                <Input
                  id="team-captain"
                  value={captainName}
                  onChange={(e) => setCaptainName(e.target.value)}
                />
              </Field>
            )}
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
          <Field label={t.dashboard.teamLabel} htmlFor="player-team" required>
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
          <Field
            label={t.dashboard.playerFullNameLabel}
            htmlFor="player-name"
            required
          >
            <Input
              id="player-name"
              required
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <Field
              label={t.dashboard.positionLabel}
              htmlFor="player-pos"
              className="sm:col-span-6"
            >
              <Select
                id="player-pos"
                value={position}
                onChange={(e) => setPosition(e.target.value as PlayerPosition)}
              >
                {POSITIONS.map((pos) => (
                  <option key={pos} value={pos}>
                    {t.positions[pos]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t.dashboard.jerseyLabel}
              htmlFor="player-num"
              className="sm:col-span-3"
            >
              <Input
                id="player-num"
                type="number"
                min={1}
                max={99}
                value={jerseyNumber}
                onChange={(e) => setJerseyNumber(e.target.value)}
              />
            </Field>
            {isSchool ? (
              <Field
                label={t.dashboard.schoolClassLabel}
                htmlFor="player-school-class"
                className="sm:col-span-3"
                required
              >
                <Input
                  id="player-school-class"
                  maxLength={12}
                  placeholder={t.dashboard.schoolClassPlaceholder}
                  value={schoolClass}
                  onChange={(e) => setSchoolClass(e.target.value)}
                  required
                />
              </Field>
            ) : (
              <Field
                label={t.dashboard.birthYearLabel}
                htmlFor="player-birth-year"
                className="sm:col-span-3"
              >
                <Input
                  id="player-birth-year"
                  type="number"
                  min={1950}
                  max={2012}
                  placeholder="2004"
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                />
              </Field>
            )}
          </div>
          {isSchool ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                {t.dashboard.schoolPupilsNote}
              </p>
              <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] border border-border bg-background/60 p-3.5 text-sm leading-snug text-muted-foreground transition-colors hover:border-border-strong">
                <input
                  type="checkbox"
                  required
                  checked={guardianConsent}
                  onChange={(e) => setGuardianConsent(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
                />
                <span>{t.dashboard.guardianConsentLabel}</span>
              </label>
            </div>
          ) : null}
          {showHemis ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label={t.marra.ops.hemis.idLabel}
                htmlFor="player-hemis-id"
              >
                <Input
                  id="player-hemis-id"
                  maxLength={64}
                  placeholder={t.marra.ops.hemis.idPlaceholder}
                  value={hemisStudentId}
                  onChange={(e) => setHemisStudentId(e.target.value)}
                />
              </Field>
              <Field
                label={t.marra.ops.hemis.urlLabel}
                htmlFor="player-hemis-url"
              >
                <Input
                  id="player-hemis-url"
                  type="url"
                  maxLength={500}
                  placeholder={t.marra.ops.hemis.urlPlaceholder}
                  value={hemisCertificateUrl}
                  onChange={(e) => setHemisCertificateUrl(e.target.value)}
                />
              </Field>
            </div>
          ) : null}
          <Button
            type="submit"
            variant="secondary"
            disabled={busy || teams.length === 0}
          >
            {t.common.create}
          </Button>
        </form>
      </div>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-foreground sm:text-2xl">
            {t.dashboard.teamsTab} ({players.length})
          </h2>
          {teams.length > 0 ? (
            <span className="tabular-nums-mono text-xs text-subtle-foreground sm:text-sm">
              {t.banksPage.teamsCount}: {teams.length}
            </span>
          ) : null}
        </div>
        {emptyTeams.length > 0 ? (
          <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-dashed border-border px-4 py-3 text-sm">
            <span className="font-semibold text-foreground">
              {t.dashboard.teamsWithoutPlayers}:{" "}
              {emptyTeams.map((tm) => tm.name).join(", ")}
            </span>
            <span className="text-muted-foreground">
              {t.dashboard.teamsWithoutPlayersHint}
            </span>
          </div>
        ) : null}
        {players.length === 0 ? (
          emptyTeams.length > 0 ? null : <EmptyState message={t.common.noData} />
        ) : (
          <DataTableWrap>
            <DataTable>
              <thead>
                <tr>
                  <DataTh className="w-12 sm:w-20">#</DataTh>
                  <DataTh>{t.dashboard.fullNameCol}</DataTh>
                  <DataTh className="hidden sm:table-cell">
                    {t.nav.teams}
                  </DataTh>
                  <DataTh className="hidden md:table-cell">
                    {t.dashboard.positionLabel}
                  </DataTh>
                  {showHemis ? (
                    <DataTh>{t.marra.ops.hemis.colHeader}</DataTh>
                  ) : null}
                  <DataTh align="right">{t.common.actions}</DataTh>
                </tr>
              </thead>
              <tbody>
                {players.map((p) => {
                  const isEditing = editingPlayerId === p.id;
                  const teamLabel = p.primary_team_id
                    ? (teamNameById.get(p.primary_team_id) ?? "-")
                    : "-";
                  const hasSafeCertUrl = Boolean(
                    p.hemis_certificate_url &&
                      isSafeHttpsUrl(p.hemis_certificate_url)
                  );
                  const hasHemisData = Boolean(
                    p.hemis_student_id || p.hemis_certificate_url
                  );

                  return (
                    <tr key={p.id} className="bsl-row-interactive hover-lift-row">
                      <DataTd className="tabular-nums-mono font-bold">
                        {isEditing ? (
                          <Input
                            aria-label={t.dashboard.jerseyLabel}
                            type="number"
                            min={1}
                            max={99}
                            value={editJersey}
                            onChange={(e) => setEditJersey(e.target.value)}
                            className="w-16 sm:w-20"
                          />
                        ) : (
                          (p.jersey_number ?? "-")
                        )}
                      </DataTd>
                      <DataTd className="font-medium text-foreground">
                        {isEditing ? (
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <Input
                                aria-label={t.dashboard.playerFullNameLabel}
                                value={editFullName}
                                onChange={(e) =>
                                  setEditFullName(e.target.value)
                                }
                                className="min-w-[160px] sm:min-w-[180px]"
                              />
                              {isSchool ? (
                                <Input
                                  aria-label={t.dashboard.schoolClassLabel}
                                  maxLength={12}
                                  placeholder={t.dashboard.schoolClassPlaceholder}
                                  value={editSchoolClass}
                                  onChange={(e) =>
                                    setEditSchoolClass(e.target.value)
                                  }
                                  className="w-24"
                                />
                              ) : (
                                <Input
                                  aria-label={t.dashboard.birthYearLabel}
                                  type="number"
                                  min={1950}
                                  max={2012}
                                  placeholder="2004"
                                  value={editBirthYear}
                                  onChange={(e) =>
                                    setEditBirthYear(e.target.value)
                                  }
                                  className="w-24"
                                />
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-0.5">
                            <span className="leading-snug">{p.full_name}</span>
                            <span className="text-xs text-subtle-foreground md:hidden">
                              <span className="sm:hidden">{teamLabel} · </span>
                              {t.positions[p.position]}
                              {p.school_class
                                ? ` · ${p.school_class}`
                                : p.birth_year
                                  ? ` · ${p.birth_year}`
                                  : ""}
                            </span>
                            {p.school_class || p.birth_year ? (
                              <span className="tabular-nums-mono hidden text-xs text-subtle-foreground md:inline">
                                {p.school_class ?? p.birth_year}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </DataTd>
                      <DataTd className="hidden text-muted-foreground sm:table-cell">
                        {teamLabel}
                      </DataTd>
                      <DataTd
                        className={`text-muted-foreground ${
                          isEditing ? "table-cell" : "hidden md:table-cell"
                        }`}
                      >
                        {isEditing ? (
                          <Select
                            aria-label={t.dashboard.positionLabel}
                            value={editPosition}
                            onChange={(e) =>
                              setEditPosition(e.target.value as PlayerPosition)
                            }
                            className="min-w-[150px]"
                          >
                            {POSITIONS.map((pos) => (
                              <option key={pos} value={pos}>
                                {t.positions[pos]}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          t.positions[p.position]
                        )}
                      </DataTd>
                      {showHemis ? (
                        <DataTd>
                          {isEditing ? (
                            <div className="flex min-w-[200px] flex-col gap-1.5">
                            <Input
                              aria-label={t.marra.ops.hemis.idLabel}
                              placeholder={t.marra.ops.hemis.idPlaceholder}
                              value={editHemisStudentId}
                              onChange={(e) =>
                                setEditHemisStudentId(e.target.value)
                              }
                            />
                            <Input
                              aria-label={t.marra.ops.hemis.urlLabel}
                              type="url"
                              placeholder={t.marra.ops.hemis.urlPlaceholder}
                              value={editHemisCertificateUrl}
                              onChange={(e) =>
                                setEditHemisCertificateUrl(e.target.value)
                              }
                            />
                            <span className="text-[11px] text-subtle-foreground">
                              {t.marra.ops.hemis.urlHint}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            {p.hemis_verified_at ? (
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
                            <div className="flex flex-wrap items-center gap-2 text-xs text-subtle-foreground">
                              {p.hemis_student_id ? (
                                <span className="tabular-nums-mono">
                                  ID: {p.hemis_student_id}
                                </span>
                              ) : null}
                              {hasSafeCertUrl ? (
                                <a
                                  href={p.hemis_certificate_url!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                                >
                                  <span>{t.marra.ops.hemis.openCert}</span>
                                  <ExternalLink
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                </a>
                              ) : null}
                            </div>
                          </div>
                          )}
                        </DataTd>
                      ) : null}
                      <DataTd align="right">
                        {isEditing ? (
                          <div className="flex flex-wrap justify-end gap-1.5 sm:gap-2">
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={busy}
                              onClick={() => handleSavePlayer(p.id)}
                            >
                              {t.common.save}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => setEditingPlayerId(null)}
                            >
                              {t.common.cancel}
                            </Button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap justify-end gap-1.5 sm:gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => startEditPlayer(p)}
                            >
                              {t.dashboard.editPlayer}
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busy}
                              onClick={() => setArchiveTarget(p)}
                            >
                              {t.dashboard.archivePlayer}
                            </Button>
                          </div>
                        )}
                      </DataTd>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </DataTableWrap>
        )}
      </section>

      <ConfirmDialog
        open={archiveTarget !== null}
        title={t.dashboard.archivePlayerTitle}
        description={
          archiveTarget
            ? `${archiveTarget.full_name} — ${t.dashboard.archivePlayerDescription}`
            : t.dashboard.archivePlayerDescription
        }
        confirmLabel={t.dashboard.archivePlayer}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
