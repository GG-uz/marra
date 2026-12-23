"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { ToastBanner } from "@/components/ui/toast";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

const MAX_PHOTOS = 3;

/** Public match photo gallery; organizers/admins also get add/remove controls. */
export function MatchPhotos({
  matchId,
  photos,
  canManage,
  blocked = false,
  t,
}: {
  matchId: string;
  photos: { id: string; imageUrl: string | null }[];
  canManage: boolean;
  /** A school in this match has not allowed photos: hidden from viewers, no uploads. */
  blocked?: boolean;
  t: Dictionary;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(
    null
  );

  if (blocked && !canManage) return null;
  if (photos.length === 0 && !canManage) return null;

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(`/api/matches/${matchId}/photos`, { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: localizeApiError(data, t, t.common.actionFailed) });
        return;
      }
      setMessage({ kind: "success", text: t.marra.matchPhotos.uploaded });
      announceSaved();
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: t.common.networkError });
    } finally {
      setBusy(false);
    }
  }

  async function remove(photoId: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/matches/${matchId}/photos/${photoId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: localizeApiError(data, t, t.common.actionFailed) });
        return;
      }
      announceSaved();
      router.refresh();
    } catch {
      setMessage({ kind: "error", text: t.common.networkError });
    } finally {
      setBusy(false);
    }
  }

  const limitReached = photos.length >= MAX_PHOTOS;

  return (
    <section data-testid="match-photos" className="mt-12 flex flex-col gap-5">
      <h2 className="font-display text-2xl font-bold text-foreground">
        {t.marra.matchPhotos.title}
      </h2>

      {message ? (
        <ToastBanner
          kind={message.kind}
          message={message.text}
          onDismiss={() => setMessage(null)}
        />
      ) : null}

      {photos.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {photos.map((photo) => (
            <li key={photo.id} className="flex flex-col gap-2">
              {photo.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- served from our own validated upload route
                <img
                  src={photo.imageUrl}
                  alt={t.marra.matchPhotos.alt}
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-[var(--radius-md)] border border-border bg-surface object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="aspect-[4/3] w-full rounded-[var(--radius-md)] border border-dashed border-border bg-surface"
                />
              )}
              {canManage ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => remove(photo.id)}
                >
                  {t.marra.matchPhotos.remove}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {canManage && blocked ? (
        <p className="text-sm text-muted-foreground">{t.marra.matchPhotos.schoolBlocked}</p>
      ) : canManage ? (
        limitReached ? (
          <p className="text-sm text-muted-foreground">{t.marra.matchPhotos.limitReached}</p>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={`match-photo-${matchId}`}
              className="text-sm font-medium text-foreground"
            >
              {t.marra.matchPhotos.add}
            </label>
            <input
              id={`match-photo-${matchId}`}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
                e.target.value = "";
              }}
              className="max-w-full text-sm text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-[var(--radius-sm)] file:border file:border-border file:bg-surface file:px-3 file:py-2 file:font-semibold file:text-foreground"
            />
            <span className="text-xs text-subtle-foreground">{t.marra.matchPhotos.hint}</span>
          </div>
        )
      ) : null}
    </section>
  );
}
