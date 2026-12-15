"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import type { MatchChallengeRecord } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { localizeApiError } from "@/lib/api-error";
import { downscaleImage } from "@/lib/client/downscale-image";
import { announceSaved } from "@/lib/ui/confirm";

/**
 * Friendly match score from one side (PLAN.md 6.46): both teams send the
 * score and a photo; the same score confirms the match, a different one opens
 * a dispute that MARRA settles.
 */
export function ScoreReportForm({
  challenge: ch,
  t,
}: {
  challenge: MatchChallengeRecord;
  t: Dictionary;
}) {
  const router = useRouter();
  const r = t.marra.ops.challenges.scoreReport;
  const homeName = ch.challengerTeamName;
  const awayName = ch.opponentTeamName ?? ch.opponentOrgShortName;
  const [home, setHome] = useState(ch.myScoreReport ? String(ch.myScoreReport.homeScore) : "");
  const [away, setAway] = useState(ch.myScoreReport ? String(ch.myScoreReport.awayScore) : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (ch.resultingMatchDisputed) {
    return <p className="w-full text-sm text-[var(--color-warning)]">{r.disputed}</p>;
  }

  const idBase = `score-${ch.id}`;
  const photoNeeded = !ch.photosBlocked;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (home === "" || away === "") {
      setError(r.scoreRequired);
      return;
    }
    if (photoNeeded && !photo) {
      setError(r.photoRequired);
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set("homeScore", home);
      form.set("awayScore", away);
      if (photoNeeded && photo) form.set("file", await downscaleImage(photo));
      const res = await fetch(`/api/matches/${ch.resultingMatchId}/score-report`, {
        method: "POST",
        body: form,
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-3 text-sm">
      {ch.myScoreReport ? (
        <p className="text-muted-foreground">
          {r.waiting.replace(
            "{score}",
            `${ch.myScoreReport.homeScore} : ${ch.myScoreReport.awayScore}`
          )}
        </p>
      ) : (
        <p className="text-muted-foreground">{photoNeeded ? r.hint : r.hintNoPhoto}</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={homeName} htmlFor={`${idBase}-home`}>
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
        <Field label={awayName} htmlFor={`${idBase}-away`}>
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
      </div>
      {photoNeeded ? (
        <Field label={r.photoLabel} htmlFor={`${idBase}-photo`} hint={r.photoHint}>
          <Input
            id={`${idBase}-photo`}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
          />
        </Field>
      ) : (
        <p className="text-xs text-muted-foreground">{r.photosBlocked}</p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="sm" disabled={busy}>
          {ch.myScoreReport ? r.resubmit : r.submit}
        </Button>
      </div>
    </form>
  );
}
