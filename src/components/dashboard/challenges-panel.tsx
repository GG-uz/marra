"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Info, Swords } from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type {
  DisciplineRecord,
  MatchChallengeRecord,
  MatchChallengeStatus,
} from "@/types/domain";
import { formatTashkentDateTime } from "@/lib/format";
import { formatCityName } from "@/lib/constants/cities";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";
import { ScoreReportForm } from "@/components/dashboard/score-report-form";

interface OwnTeamItem {
  id: string;
  name: string;
  short_code: string;
  sport_id: string;
  sport_slug: string;
}

interface OpponentOrgItem {
  id: string;
  name: string;
  shortName: string;
  city: string;
}

function challengeStatusVariant(
  status: MatchChallengeStatus
): "warning" | "success" | "danger" | "neutral" {
  if (status === "ACCEPTED") return "success";
  if (status === "DECLINED") return "danger";
  if (status === "CANCELLED") return "neutral";
  return "warning";
}

export function ChallengesPanel({
  disciplines,
  ownTeams,
  opponentOrgs,
  typeText,
  incoming,
  outgoing,
  locale,
  t,
}: {
  disciplines: DisciplineRecord[];
  ownTeams: OwnTeamItem[];
  opponentOrgs: OpponentOrgItem[];
  typeText: Dictionary["marra"]["ops"]["challenges"]["byType"]["SCHOOL"];
  incoming: MatchChallengeRecord[];
  outgoing: MatchChallengeRecord[];
  locale: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const cText = t.marra.ops.challenges;

  const [disciplineId, setDisciplineId] = useState(
    // Start with a sport the organization already has a team in.
    (disciplines.find((d) => ownTeams.some((tm) => tm.sport_id === d.id)) ??
      disciplines[0])?.id ?? ""
  );
  const isFootball =
    disciplines.find((d) => d.id === disciplineId)?.slug === "football";
  const eligibleOwnTeams = ownTeams.filter((tm) => tm.sport_id === disciplineId);
  const [challengerTeamId, setChallengerTeamId] = useState(
    eligibleOwnTeams[0]?.id ?? ""
  );
  const [opponentOrgId, setOpponentOrgId] = useState(opponentOrgs[0]?.id ?? "");
  const [proposedAtLocal, setProposedAtLocal] = useState("");
  const [venue, setVenue] = useState("");
  const [note, setNote] = useState("");
  const [isRated, setIsRated] = useState(true);

  const [acceptTeamDrafts, setAcceptTeamDrafts] = useState<
    Record<string, string>
  >({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const resolvedChallengerTeamId = eligibleOwnTeams.some(
    (tm) => tm.id === challengerTeamId
  )
    ? challengerTeamId
    : (eligibleOwnTeams[0]?.id ?? "");

  async function handleCreateChallenge(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!resolvedChallengerTeamId) {
      setError(cText.noTeamForDiscipline);
      return;
    }
    if (!proposedAtLocal) return;

    setBusy(true);
    try {
      const res = await fetch("/api/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disciplineId,
          challengerTeamId: resolvedChallengerTeamId,
          opponentOrgId,
          isRated,
          proposedAt: new Date(proposedAtLocal).toISOString(),
          venue,
          note,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setVenue("");
      setNote("");
      setProposedAtLocal("");
      setNotice(typeText.createdNotice);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  async function handleRespond(
    challengeId: string,
    payload:
      | { action: "ACCEPT"; opponentTeamId: string }
      | { action: "DECLINE" }
      | { action: "CANCEL" },
    successMsg: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/challenges/${challengeId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setNotice(successMsg);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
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

      {/* Fair-play referee notice */}
      <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
        <Info
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p className="leading-relaxed">{cText.refereeRuleNotice}</p>
      </div>

      {/* Create Challenge Form */}
      <form
        onSubmit={handleCreateChallenge}
        className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6"
      >
        <div className="flex items-center gap-2">
          <Swords className="size-5 text-primary" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold text-foreground">
            {typeText.createTitle}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field
            label={cText.disciplineLabel}
            htmlFor="chal-discipline"
            required
          >
            <Select
              id="chal-discipline"
              value={disciplineId}
              onChange={(e) => {
                const nextDisc = e.target.value;
                setDisciplineId(nextDisc);
                const firstTeam = ownTeams.find(
                  (tm) => tm.sport_id === nextDisc
                );
                setChallengerTeamId(firstTeam?.id ?? "");
              }}
              required
            >
              {disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {locale === "uz" ? d.nameUz : d.nameRu}
                </option>
              ))}
            </Select>
          </Field>

          <Field label={cText.yourTeamLabel} htmlFor="chal-team" required>
            <Select
              id="chal-team"
              value={resolvedChallengerTeamId}
              onChange={(e) => setChallengerTeamId(e.target.value)}
              disabled={eligibleOwnTeams.length === 0}
              required
            >
              {eligibleOwnTeams.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : (
                eligibleOwnTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {tm.name} ({tm.short_code})
                  </option>
                ))
              )}
            </Select>
          </Field>

          <Field
            label={typeText.opponentOrgLabel}
            htmlFor="chal-opponent"
            required
          >
            <Select
              id="chal-opponent"
              value={opponentOrgId}
              onChange={(e) => setOpponentOrgId(e.target.value)}
              disabled={opponentOrgs.length === 0}
              required
            >
              {opponentOrgs.length === 0 ? (
                <option value="">{t.common.noData}</option>
              ) : null}
              {opponentOrgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.shortName} — {org.name} ({formatCityName(org.city, locale)})
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {eligibleOwnTeams.length === 0 ? (
          <p className="text-sm text-[var(--color-warning)]">
            {cText.noTeamForDiscipline}
          </p>
        ) : null}

        {opponentOrgs.length === 0 ? (
          <p className="text-sm text-[var(--color-warning)]">
            {typeText.noOpponents}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={cText.proposedAtLabel}
            htmlFor="chal-proposed-at"
            required
          >
            <Input
              id="chal-proposed-at"
              type="datetime-local"
              required
              value={proposedAtLocal}
              onChange={(e) => setProposedAtLocal(e.target.value)}
            />
          </Field>
          <Field label={cText.venueLabel} htmlFor="chal-venue">
            <Input
              id="chal-venue"
              maxLength={200}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
            {isFootball ? (
              <a
                href={`https://www.bron24.uz/${locale}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-fit items-center gap-1 py-1 text-sm text-foreground underline underline-offset-4 hover:text-primary"
              >
                <span>{cText.findPitchLink}</span>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
              </a>
            ) : null}
          </Field>
        </div>

        <Field label={cText.noteLabel} htmlFor="chal-note">
          <Textarea
            id="chal-note"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <label className="inline-flex w-fit cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={isRated}
            onChange={(e) => setIsRated(e.target.checked)}
            className="size-4 rounded border-border accent-[var(--color-accent)]"
          />
          <span>{cText.isRatedLabel}</span>
        </label>

        <div>
          <Button
            type="submit"
            loading={busy}
            disabled={
              eligibleOwnTeams.length === 0 ||
              opponentOrgs.length === 0 ||
              disciplines.length === 0
            }
          >
            {cText.sendButton}
          </Button>
        </div>
      </form>

      {/* Incoming & Outgoing Challenges */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {/* Incoming */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl font-bold text-foreground">
            {cText.incomingTitle} ({incoming.length})
          </h2>
          {incoming.length === 0 ? (
            <EmptyState message={cText.emptyIncoming} />
          ) : (
            <div className="flex flex-col gap-3">
              {incoming.map((ch) => {
                const matchingTeams = ownTeams.filter(
                  (tm) => tm.sport_id === ch.disciplineId
                );
                const selectedOppTeam =
                  acceptTeamDrafts[ch.id] ?? matchingTeams[0]?.id ?? "";
                const discName =
                  locale === "uz" ? ch.disciplineNameUz : ch.disciplineNameRu;

                return (
                  <div
                    key={ch.id}
                    className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={challengeStatusVariant(ch.status)}>
                          {cText.statuses[ch.status]}
                        </Badge>
                        <Badge variant={ch.isRated ? "info" : "neutral"}>
                          {ch.isRated ? cText.ratedBadge : cText.unratedBadge}
                        </Badge>
                        <span className="text-xs font-medium text-subtle-foreground">
                          {discName}
                        </span>
                      </div>
                      <span className="tabular-nums-mono text-xs text-subtle-foreground">
                        {formatTashkentDateTime(ch.proposedAt, locale)}
                      </span>
                    </div>

                    <div className="flex flex-col gap-0.5">
                      <p className="font-display text-base font-bold text-foreground">
                        {ch.challengerOrgShortName} ({ch.challengerTeamName})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ch.challengerOrgName}
                        {ch.venue ? ` · ${ch.venue}` : ""}
                      </p>
                      {ch.note ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {ch.note}
                        </p>
                      ) : null}
                    </div>

                    {ch.status === "PENDING" ? (
                      <div className="flex flex-col gap-3 border-t border-border/60 pt-3">
                        {matchingTeams.length === 0 ? (
                          <p className="text-xs text-[var(--color-warning)]">
                            {cText.noTeamForDiscipline}
                          </p>
                        ) : (
                          <Field
                            label={cText.selectOpponentTeam}
                            htmlFor={`accept-team-${ch.id}`}
                          >
                            <Select
                              id={`accept-team-${ch.id}`}
                              value={selectedOppTeam}
                              onChange={(e) =>
                                setAcceptTeamDrafts((prev) => ({
                                  ...prev,
                                  [ch.id]: e.target.value,
                                }))
                              }
                            >
                              {matchingTeams.map((tm) => (
                                <option key={tm.id} value={tm.id}>
                                  {tm.name} ({tm.short_code})
                                </option>
                              ))}
                            </Select>
                          </Field>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busy || !selectedOppTeam}
                            onClick={() =>
                              handleRespond(
                                ch.id,
                                {
                                  action: "ACCEPT",
                                  opponentTeamId: selectedOppTeam,
                                },
                                cText.acceptedNotice
                              )
                            }
                          >
                            {cText.acceptButton}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() =>
                              handleRespond(
                                ch.id,
                                { action: "DECLINE" },
                                cText.declinedNotice
                              )
                            }
                          >
                            {cText.declineButton}
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {ch.status === "ACCEPTED" && ch.resultingMatchId ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <Badge variant="success">
                          {cText.matchCreatedBadge}
                        </Badge>
                        {ch.resultingMatchStatus === "FINISHED" &&
                        ch.resultingHomeScore !== null &&
                        ch.resultingAwayScore !== null ? (
                          <span className="tabular-nums-mono font-bold text-foreground">
                            {ch.resultingHomeScore} : {ch.resultingAwayScore}
                          </span>
                        ) : (
                          <ScoreReportForm challenge={ch} t={t} />
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Outgoing */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-xl font-bold text-foreground">
            {cText.outgoingTitle} ({outgoing.length})
          </h2>
          {outgoing.length === 0 ? (
            <EmptyState message={cText.emptyOutgoing} />
          ) : (
            <div className="flex flex-col gap-3">
              {outgoing.map((ch) => {
                const discName =
                  locale === "uz" ? ch.disciplineNameUz : ch.disciplineNameRu;

                return (
                  <div
                    key={ch.id}
                    className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-surface p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={challengeStatusVariant(ch.status)}>
                          {cText.statuses[ch.status]}
                        </Badge>
                        <Badge variant={ch.isRated ? "info" : "neutral"}>
                          {ch.isRated ? cText.ratedBadge : cText.unratedBadge}
                        </Badge>
                        <span className="text-xs font-medium text-subtle-foreground">
                          {discName}
                        </span>
                      </div>
                      <span className="tabular-nums-mono text-xs text-subtle-foreground">
                        {formatTashkentDateTime(ch.proposedAt, locale)}
                      </span>
                    </div>

                    <div className="flex flex-col gap-0.5">
                      <p className="font-display text-base font-bold text-foreground">
                        {ch.challengerTeamName} vs {ch.opponentOrgShortName}
                        {ch.opponentTeamName ? ` (${ch.opponentTeamName})` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {ch.opponentOrgName}
                        {ch.venue ? ` · ${ch.venue}` : ""}
                      </p>
                      {ch.note ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {ch.note}
                        </p>
                      ) : null}
                    </div>

                    {ch.status === "PENDING" ? (
                      <div className="border-t border-border/60 pt-3">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            handleRespond(
                              ch.id,
                              { action: "CANCEL" },
                              cText.cancelledNotice
                            )
                          }
                        >
                          {cText.cancelButton}
                        </Button>
                      </div>
                    ) : null}

                    {ch.status === "ACCEPTED" && ch.resultingMatchId ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                        <Badge variant="success">
                          {cText.matchCreatedBadge}
                        </Badge>
                        {ch.resultingMatchStatus === "FINISHED" &&
                        ch.resultingHomeScore !== null &&
                        ch.resultingAwayScore !== null ? (
                          <span className="tabular-nums-mono font-bold text-foreground">
                            {ch.resultingHomeScore} : {ch.resultingAwayScore}
                          </span>
                        ) : (
                          <ScoreReportForm challenge={ch} t={t} />
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
