"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { DisputedMatchItem } from "@/lib/db/score-reports";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { localizeApiError } from "@/lib/api-error";
import { formatTashkentDateTime } from "@/lib/format";
import { announceSaved } from "@/lib/ui/confirm";

/** Open friendly-match score disputes: MARRA sets the final score or removes the match. */
export function ScoreDisputesPanel({
  disputes,
  locale,
  t,
}: {
  disputes: DisputedMatchItem[];
  locale: Locale;
  t: Dictionary;
}) {
  const d = t.admin.scoreDisputes;
  return (
    <section
      aria-labelledby="score-disputes-title"
      className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-[var(--color-warning)]/50 bg-[var(--color-warning-bg)]/40 p-4 sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="score-disputes-title" className="text-lg font-bold text-foreground">
          {d.title} · {disputes.length}
        </h2>
        <p className="text-sm text-muted-foreground">{d.hint}</p>
      </div>
      <ul className="flex flex-col gap-4">
        {disputes.map((m) => (
          <DisputeRow key={m.matchId} match={m} locale={locale} t={t} />
        ))}
      </ul>
    </section>
  );
}

function DisputeRow({
  match: m,
  locale,
  t,
}: {
  match: DisputedMatchItem;
  locale: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const d = t.admin.scoreDisputes;
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function send(body: object) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/matches/${m.matchId}/dispute`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setConfirmRemove(false);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  function setScore(event: React.FormEvent) {
    event.preventDefault();
    if (home === "" || away === "") {
      setError(t.marra.ops.challenges.scoreReport.scoreRequired);
      return;
    }
    void send({ action: "SET_SCORE", homeScore: Number(home), awayScore: Number(away) });
  }

  const sport = locale === "uz" ? m.disciplineNameUz : m.disciplineNameRu;
  const idBase = `dispute-${m.matchId}`;

  return (
    <li className="flex flex-col gap-3 border-t border-border/60 pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a
          href={`/matches/${m.matchId}`}
          className="font-semibold text-foreground underline-offset-4 hover:underline"
        >
          {m.homeTeamName} ({m.homeOrgShortName}) — {m.awayTeamName} ({m.awayOrgShortName})
        </a>
        <span className="text-xs text-muted-foreground">
          {sport}
          {m.scheduledAt ? ` · ${formatTashkentDateTime(m.scheduledAt, locale)}` : ""}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {m.reports.map((r) => (
          <div key={r.organizationShortName} className="flex gap-3">
            {r.photoUrl ? (
              <a href={r.photoUrl} target="_blank" rel="noopener noreferrer" className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- private upload, served as is */}
                <img
                  src={r.photoUrl}
                  alt={d.photoAlt.replace("{org}", r.organizationShortName)}
                  className="h-20 w-28 rounded-[var(--radius-sm)] border border-border object-cover"
                />
              </a>
            ) : null}
            <div className="flex flex-col text-sm">
              <span className="text-muted-foreground">
                {d.reportBy.replace("{org}", r.organizationShortName)}
              </span>
              <span className="tabular-nums-mono text-lg font-bold text-foreground">
                {r.homeScore} : {r.awayScore}
              </span>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={setScore} className="flex flex-wrap items-end gap-3">
        <Field label={m.homeTeamName} htmlFor={`${idBase}-home`} className="w-28">
          <Input
            id={`${idBase}-home`}
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={home}
            onChange={(e) => setHome(e.target.value)}
            className="tabular-nums-mono"
          />
        </Field>
        <Field label={m.awayTeamName} htmlFor={`${idBase}-away`} className="w-28">
          <Input
            id={`${idBase}-away`}
            type="number"
            inputMode="numeric"
            min={0}
            max={99}
            value={away}
            onChange={(e) => setAway(e.target.value)}
            className="tabular-nums-mono"
          />
        </Field>
        <Button type="submit" size="sm" disabled={busy}>
          {d.setScore}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="danger"
          disabled={busy}
          onClick={() => setConfirmRemove(true)}
        >
          {d.remove}
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={confirmRemove}
        title={d.removeTitle}
        description={d.removeDescription}
        confirmLabel={d.remove}
        cancelLabel={t.common.cancel}
        variant="danger"
        busy={busy}
        onConfirm={() => void send({ action: "REMOVE" })}
        onCancel={() => setConfirmRemove(false)}
      />
    </li>
  );
}
