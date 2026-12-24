"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Award, Plus, Swords, Trash2 } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type {
  DisciplineRecord,
  MatchType,
  TournamentTier,
} from "@/types/domain";
import type {
  ActiveVerifiedTeamOption,
  StandaloneMatchItem,
  VenueRecord,
} from "@/lib/db/queries";
import { NON_ELO_TIER_PRESETS } from "@/lib/domain/non-elo-engine";
import { formatTashkentDateTime } from "@/lib/format";
import { formatCityName } from "@/lib/constants/cities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { MatchStatusBadge } from "@/components/league/status-badges";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

export interface MatchConfirmFeedback {
  ratingStatus: string;
  homeDelta: number | null;
  awayDelta: number | null;
  message: string;
  variant: "success" | "warning" | "neutral";
}

export function formatTierPreset(tier: TournamentTier): string {
  const p = NON_ELO_TIER_PRESETS[tier];
  return `${p.champion} / ${p.runnerUp} / ${p.thirdPlace} / ${p.fourthPlace} / ${p.participant} M`;
}

export function buildMatchConfirmFeedback(
  data: {
    ratingStatus?: string;
    homeDelta?: number | null;
    awayDelta?: number | null;
    eloResult?: { homeDelta: number; awayDelta: number } | null;
  },
  homeLabel: string,
  awayLabel: string,
  t: Dictionary
): MatchConfirmFeedback {
  const status = data.ratingStatus ?? "UNRATED";
  const homeDelta = data.homeDelta ?? data.eloResult?.homeDelta ?? null;
  const awayDelta = data.awayDelta ?? data.eloResult?.awayDelta ?? null;

  if (
    (status === "APPLIED" || status === "CORRECTED") &&
    homeDelta !== null &&
    awayDelta !== null
  ) {
    const hSign = homeDelta >= 0 ? `+${homeDelta}` : `${homeDelta}`;
    const aSign = awayDelta >= 0 ? `+${awayDelta}` : `${awayDelta}`;
    const prefix =
      status === "CORRECTED"
        ? t.marra.ops.organizer.eloCorrectedPrefix
        : t.marra.ops.organizer.eloAppliedPrefix;
    return {
      ratingStatus: status,
      homeDelta,
      awayDelta,
      variant: "success",
      message: `${prefix} ${homeLabel} ${hSign} M / ${awayLabel} ${aSign} M`,
    };
  }
  if (status === "ANTI_FARM_BLOCKED") {
    return {
      ratingStatus: status,
      homeDelta: 0,
      awayDelta: 0,
      variant: "warning",
      message: t.marra.ops.organizer.antiFarmBlockedBanner,
    };
  }
  if (status === "ALREADY_RATED") {
    return {
      ratingStatus: status,
      homeDelta: null,
      awayDelta: null,
      variant: "neutral",
      message: t.marra.ops.organizer.alreadyRatedBanner,
    };
  }
  return {
    ratingStatus: status,
    homeDelta: null,
    awayDelta: null,
    variant: "neutral",
    message: t.marra.ops.organizer.unratedConfirmBanner,
  };
}

export function StandaloneMatchesPanel({
  disciplines,
  verifiedTeams,
  venues,
  standaloneMatches,
  canScoreChallenges,
  activeSeasonId,
  locale,
  t,
  onSuccess,
  onError,
}: {
  disciplines: DisciplineRecord[];
  verifiedTeams: ActiveVerifiedTeamOption[];
  venues: VenueRecord[];
  standaloneMatches: StandaloneMatchItem[];
  /** Challenge matches are scored by the teams; only MARRA's admin may step in. */
  canScoreChallenges: boolean;
  activeSeasonId: string | null;
  locale: Locale;
  t: Dictionary;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const router = useRouter();
  const oText = t.marra.ops.organizer;

  const sportsDisciplines = disciplines.filter((d) => d.category === "SPORTS");
  const selectableDisciplines =
    sportsDisciplines.length > 0 ? sportsDisciplines : disciplines;

  const [disciplineId, setDisciplineId] = useState(
    selectableDisciplines[0]?.id ?? ""
  );
  const discTeams = verifiedTeams.filter((tm) => tm.disciplineId === disciplineId);
  const [homeTeamId, setHomeTeamId] = useState(discTeams[0]?.id ?? "");
  const [awayTeamId, setAwayTeamId] = useState(
    discTeams.find((tm) => tm.organizationId !== discTeams[0]?.organizationId)
      ?.id ??
      discTeams[1]?.id ??
      ""
  );
  const [matchType, setMatchType] = useState<MatchType>("FRIENDLY");
  const [isRated, setIsRated] = useState(true);
  const [roundName, setRoundName] = useState("");
  const [venueId, setVenueId] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState("");
  const [busy, setBusy] = useState(false);

  const [scores, setScores] = useState<
    Record<string, { home: string; away: string }>
  >({});
  const [feedbackByMatch, setFeedbackByMatch] = useState<
    Record<string, MatchConfirmFeedback>
  >({});

  const resolvedHomeTeamId = discTeams.some((tm) => tm.id === homeTeamId)
    ? homeTeamId
    : (discTeams[0]?.id ?? "");
  const resolvedAwayTeamId = discTeams.some(
    (tm) => tm.id === awayTeamId && tm.id !== resolvedHomeTeamId
  )
    ? awayTeamId
    : (discTeams.find((tm) => tm.id !== resolvedHomeTeamId)?.id ?? "");

  async function handleCreateStandalone(e: React.FormEvent) {
    e.preventDefault();
    if (!disciplineId || !resolvedHomeTeamId || !resolvedAwayTeamId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disciplineId,
          seasonId: activeSeasonId ?? undefined,
          homeTeamId: resolvedHomeTeamId,
          awayTeamId: resolvedAwayTeamId,
          matchType,
          isRated: matchType === "QUALIFICATION" ? false : isRated,
          roundName: roundName.trim() || "Rated Match",
          venueId: venueId || null,
          scheduledAt: scheduledLocal
            ? new Date(scheduledLocal).toISOString()
            : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setScheduledLocal("");
      onSuccess(oText.standaloneCreatedNotice);
      announceSaved();
      router.refresh();
    } catch {
      onError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmStandaloneResult(m: StandaloneMatchItem) {
    const sc = scores[m.id] ?? {
      home: m.homeScore !== null ? String(m.homeScore) : "0",
      away: m.awayScore !== null ? String(m.awayScore) : "0",
    };
    setBusy(true);
    try {
      const res = await fetch(`/api/matches/${m.id}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeScore: Number(sc.home),
          awayScore: Number(sc.away),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      const fb = buildMatchConfirmFeedback(
        data,
        m.homeOrgName ?? m.homeTeamName ?? t.organizer.homeLabel,
        m.awayOrgName ?? m.awayTeamName ?? t.organizer.awayLabel,
        t
      );
      setFeedbackByMatch((prev) => ({ ...prev, [m.id]: fb }));
      onSuccess(fb.message);
      announceSaved();
      router.refresh();
    } catch {
      onError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="org-standalone"
      className="flex scroll-mt-24 flex-col gap-6 border-t border-border pt-8 sm:pt-10"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Swords className="size-5 text-primary" aria-hidden="true" />
          <h2 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
            {oText.standaloneSectionTitle} ({standaloneMatches.length})
          </h2>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {oText.standaloneSectionSubtitle}
        </p>
      </div>

      {/* Create Standalone Match Form */}
      <form
        onSubmit={handleCreateStandalone}
        className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
      >
        <h3 className="font-display text-lg font-bold text-foreground">
          {oText.createStandaloneTitle}
        </h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label={oText.disciplineLabel} htmlFor="st-discipline" required>
            <Select
              id="st-discipline"
              value={disciplineId}
              onChange={(e) => {
                const nextDisc = e.target.value;
                setDisciplineId(nextDisc);
                const teamsForDisc = verifiedTeams.filter(
                  (tm) => tm.disciplineId === nextDisc
                );
                setHomeTeamId(teamsForDisc[0]?.id ?? "");
                setAwayTeamId(
                  teamsForDisc.find(
                    (tm) => tm.organizationId !== teamsForDisc[0]?.organizationId
                  )?.id ??
                    teamsForDisc[1]?.id ??
                    ""
                );
              }}
              required
            >
              {selectableDisciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {locale === "uz" ? d.nameUz : d.nameRu}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.organizer.homeLabel} htmlFor="st-home" required>
            <Select
              id="st-home"
              value={resolvedHomeTeamId}
              onChange={(e) => setHomeTeamId(e.target.value)}
              disabled={discTeams.length === 0}
              required
            >
              {discTeams.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                discTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.organizationShortName} · {tm.name}
                  </option>
                ))
              )}
            </Select>
          </Field>
          <Field label={t.organizer.awayLabel} htmlFor="st-away" required>
            <Select
              id="st-away"
              value={resolvedAwayTeamId}
              onChange={(e) => setAwayTeamId(e.target.value)}
              disabled={discTeams.length < 2}
              required
            >
              {discTeams.length < 2 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                discTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.organizationShortName} · {tm.name}
                  </option>
                ))
              )}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={oText.matchTypeLabel} htmlFor="st-type">
            <Select
              id="st-type"
              value={matchType}
              onChange={(e) => {
                const nextType = e.target.value as MatchType;
                setMatchType(nextType);
                if (nextType === "QUALIFICATION") {
                  setIsRated(false);
                }
              }}
            >
              <option value="FRIENDLY">{oText.matchTypes.FRIENDLY}</option>
              <option value="CHAMPIONSHIP">
                {oText.matchTypes.CHAMPIONSHIP}
              </option>
              <option value="QUALIFICATION">
                {oText.matchTypes.QUALIFICATION}
              </option>
            </Select>
          </Field>
          <Field label={t.organizer.roundLabel} htmlFor="st-round">
            <Input
              id="st-round"
              value={roundName}
              onChange={(e) => setRoundName(e.target.value)}
              required
            />
          </Field>
          <Field label={t.matchPage.venue} htmlFor="st-venue">
            <Select
              id="st-venue"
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
          <Field label={t.matchPage.kickoff} htmlFor="st-time">
            <Input
              id="st-time"
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={matchType === "QUALIFICATION" ? false : isRated}
              disabled={matchType === "QUALIFICATION"}
              onChange={(e) => setIsRated(e.target.checked)}
              className="size-4 rounded border-border accent-[var(--color-accent)]"
            />
            <span>{oText.isRatedLabel}</span>
          </label>
          <Button
            type="submit"
            variant="secondary"
            loading={busy}
            disabled={discTeams.length < 2}
          >
            {t.common.create}
          </Button>
        </div>
      </form>

      {/* Standalone & Challenge Matches List */}
      {standaloneMatches.length === 0 ? (
        <EmptyState message={oText.noStandaloneMatches} />
      ) : (
        <div className="flex flex-col gap-3">
          {standaloneMatches.map((m) => {
            const sc = scores[m.id] ?? {
              home: m.homeScore !== null ? String(m.homeScore) : "0",
              away: m.awayScore !== null ? String(m.awayScore) : "0",
            };
            const fb = feedbackByMatch[m.id];
            const discName =
              locale === "uz" ? m.disciplineNameUz : m.disciplineNameRu;

            return (
              <div
                key={m.id}
                className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-4"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <MatchStatusBadge status={m.status} t={t} />
                      <Badge variant="neutral">{discName}</Badge>
                      {m.challengeId ? (
                        <Badge variant="info">
                          {oText.challengeSourceBadge}
                        </Badge>
                      ) : null}
                      <Badge variant={m.isRated ? "success" : "neutral"}>
                        {m.isRated
                          ? t.marra.ops.challenges.ratedBadge
                          : t.marra.ops.challenges.unratedBadge}
                      </Badge>
                      {m.scheduledAt ? (
                        <span className="tabular-nums-mono text-xs text-subtle-foreground">
                          {formatTashkentDateTime(m.scheduledAt, locale)}
                        </span>
                      ) : null}
                    </div>
                    <p className="font-semibold text-foreground">
                      {m.homeOrgName ? `${m.homeOrgName} · ` : ""}
                      {m.homeTeamName ?? t.common.tba} vs{" "}
                      {m.awayOrgName ? `${m.awayOrgName} · ` : ""}
                      {m.awayTeamName ?? t.common.tba}
                    </p>
                    {m.notes ? (
                      <p className="text-xs text-muted-foreground">{m.notes}</p>
                    ) : null}
                  </div>

                  {m.challengeId && !canScoreChallenges ? (
                    <p className="text-sm text-muted-foreground">
                      {oText.challengeScoredByTeams}
                    </p>
                  ) : m.homeTeamId && m.awayTeamId && m.status !== "CANCELLED" ? (
                    <div className="flex flex-wrap items-center gap-2">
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
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        onClick={() => handleConfirmStandaloneResult(m)}
                      >
                        {t.organizer.confirmResult}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {fb ? (
                  <div
                    role="status"
                    className={`rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium ${
                      fb.variant === "warning"
                        ? "border-[var(--color-warning)]/40 bg-[var(--color-warning-bg)] text-[var(--color-warning)]"
                        : fb.variant === "success"
                          ? "border-[var(--color-success)]/40 bg-[var(--color-success-bg)] text-[var(--color-success)]"
                          : "border-border bg-surface-raised text-muted-foreground"
                    }`}
                  >
                    {fb.message}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface PlacementDraftRow {
  placement: string;
  organizationId: string;
  teamId: string;
  score: string;
}

export function AcademicPlacementsPanel({
  tournamentId,
  disciplineId,
  tier,
  verifiedOrgs,
  verifiedTeams,
  t,
  onSuccess,
  onError,
}: {
  tournamentId: string;
  disciplineId: string;
  tier: TournamentTier;
  verifiedOrgs: { id: string; name: string; shortName: string }[];
  verifiedTeams: ActiveVerifiedTeamOption[];
  t: Dictionary;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const router = useRouter();
  const oText = t.marra.ops.organizer;

  const [rows, setRows] = useState<PlacementDraftRow[]>(() =>
    verifiedOrgs.slice(0, Math.min(3, verifiedOrgs.length)).map((org, idx) => ({
      placement: String(idx + 1),
      organizationId: org.id,
      teamId: "",
      score: "",
    }))
  );
  const [busy, setBusy] = useState(false);

  function addRow() {
    const usedIds = new Set(rows.map((r) => r.organizationId));
    const nextOrg =
      verifiedOrgs.find((o) => !usedIds.has(o.id)) ?? verifiedOrgs[0];
    setRows((prev) => [
      ...prev,
      {
        placement: String(prev.length + 1),
        organizationId: nextOrg?.id ?? "",
        teamId: "",
        score: "",
      },
    ]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rows.length === 0) return;
    setBusy(true);
    try {
      const payload = {
        placements: rows
          .filter((r) => r.organizationId)
          .map((r) => ({
            organizationId: r.organizationId,
            teamId: r.teamId || null,
            placement: Number(r.placement) || 1,
            score: r.score.trim() !== "" ? Number(r.score) : null,
          })),
      };
      const res = await fetch(`/api/tournaments/${tournamentId}/placements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      onSuccess(oText.placementsSubmittedNotice);
      announceSaved();
      router.refresh();
    } catch {
      onError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      id="org-academics-placements"
      onSubmit={handleSubmit}
      className="flex scroll-mt-24 flex-col gap-4 rounded-[var(--radius-md)] border border-primary/40 bg-surface p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Award className="size-5 text-primary" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-foreground">
              {oText.academicsTitle}
            </h3>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {oText.academicsSubtitle}
          </p>
        </div>
        <Badge variant="info">
          {t.marra.tiers[tier]} · {formatTierPreset(tier)}
        </Badge>
      </div>

      <div className="flex flex-col gap-3">
        {rows.map((row, idx) => {
          const matchingTeams = verifiedTeams.filter(
            (tm) =>
              tm.organizationId === row.organizationId &&
              tm.disciplineId === disciplineId
          );
          return (
            <div
              key={idx}
              className="grid grid-cols-1 items-end gap-3 rounded-[var(--radius-sm)] border border-border bg-surface-raised p-3 sm:grid-cols-12"
            >
              <Field
                label={oText.placementCol}
                htmlFor={`pl-rank-${idx}`}
                className="sm:col-span-2"
              >
                <Input
                  id={`pl-rank-${idx}`}
                  type="number"
                  min={1}
                  max={500}
                  value={row.placement}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, placement: e.target.value } : item
                      )
                    )
                  }
                  required
                />
              </Field>
              <Field
                label={oText.organizationCol}
                htmlFor={`pl-org-${idx}`}
                className="sm:col-span-4"
              >
                <Select
                  id={`pl-org-${idx}`}
                  value={row.organizationId}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              organizationId: e.target.value,
                              teamId: "",
                            }
                          : item
                      )
                    )
                  }
                  required
                >
                  {verifiedOrgs.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.shortName} — {org.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={oText.optionalTeamCol}
                htmlFor={`pl-team-${idx}`}
                className="sm:col-span-3"
              >
                <Select
                  id={`pl-team-${idx}`}
                  value={row.teamId}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, teamId: e.target.value } : item
                      )
                    )
                  }
                >
                  <option value="">—</option>
                  {matchingTeams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={oText.optionalScoreCol}
                htmlFor={`pl-score-${idx}`}
                className="sm:col-span-2"
              >
                <Input
                  id={`pl-score-${idx}`}
                  type="number"
                  step="any"
                  placeholder="95.5"
                  value={row.score}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, score: e.target.value } : item
                      )
                    )
                  }
                />
              </Field>
              <div className="sm:col-span-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || rows.length <= 1}
                  onClick={() =>
                    setRows((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label={oText.removePlacementRow}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || verifiedOrgs.length === 0}
          onClick={addRow}
        >
          <Plus className="mr-1.5 size-4" aria-hidden="true" />
          {oText.addPlacementRow}
        </Button>

        <Button
          type="submit"
          variant="primary"
          loading={busy}
          disabled={rows.length === 0 || verifiedOrgs.length === 0}
        >
          {oText.submitPlacementsButton}
        </Button>
      </div>
    </form>
  );
}
