"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

/** SUPER_ADMIN-only editor for a tournament's real, contracted sponsor. */
export function SponsorEditor({
  tournamentId,
  initialName,
  initialUrl,
  t,
}: {
  tournamentId: string;
  initialName: string | null;
  initialUrl: string | null;
  t: Dictionary;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName ?? "");
  const [url, setUrl] = useState(initialUrl ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("name", name);
      body.set("url", url);
      if (file) body.set("file", file);
      const res = await fetch(`/api/tournaments/${tournamentId}/sponsor`, {
        method: "POST",
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: localizeApiError(data, t, t.common.actionFailed) });
        return;
      }
      setMessage({ kind: "success", text: t.marra.sponsor.saved });
      setFile(null);
      announceSaved();
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: t.common.networkError });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}/sponsor`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: localizeApiError(data, t, t.common.actionFailed) });
        return;
      }
      setName("");
      setUrl("");
      setMessage({ kind: "success", text: t.marra.sponsor.removed });
      announceSaved();
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: t.common.networkError });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={save}
      data-testid="sponsor-editor"
      className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-dashed border-border-strong bg-surface p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg font-bold text-foreground">
          {t.marra.sponsor.editTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{t.marra.sponsor.onlyReal}</p>
      </div>
      {message ? (
        <ToastBanner
          kind={message.kind}
          message={message.text}
          onDismiss={() => setMessage(null)}
        />
      ) : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t.marra.sponsor.nameLabel} htmlFor="sponsor-name" required>
          <Input
            id="sponsor-name"
            required
            minLength={2}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t.marra.sponsor.urlLabel} htmlFor="sponsor-url">
          <Input
            id="sponsor-url"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
      </div>
      <Field label={t.marra.sponsor.logoLabel} htmlFor="sponsor-logo">
        <Input
          id="sponsor-logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {t.marra.sponsor.save}
        </Button>
        {initialName ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={remove}>
            {t.marra.sponsor.remove}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
