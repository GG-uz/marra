"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/ru";
import type { OrganizationType } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CitySelect } from "@/components/ui/city-select";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { ToastBanner } from "@/components/ui/toast";
import { BankEmblem } from "@/components/league/bank-emblem";
import { localizeApiError } from "@/lib/api-error";
import { announceSaved } from "@/lib/ui/confirm";

export function BankProfilePanel({
  bank,
  locale,
  t,
}: {
  bank: {
    id: string;
    name: string;
    short_name: string;
    city: string;
    website_url: string | null;
    logo_url: string | null;
    description_ru: string;
    description_uz: string;
    type?: OrganizationType;
    match_photos_consent_at?: string | null;
  };
  locale: Locale;
  t: Dictionary;
}) {
  const router = useRouter();
  const [city, setCity] = useState(bank.city);
  const [websiteUrl, setWebsiteUrl] = useState(bank.website_url ?? "");
  const [descriptionRu, setDescriptionRu] = useState(bank.description_ru);
  const [descriptionUz, setDescriptionUz] = useState(bank.description_uz);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const isSchool = bank.type === "SCHOOL";
  const [photosAllowed, setPhotosAllowed] = useState(
    Boolean(bank.match_photos_consent_at)
  );
  const [photosSaving, setPhotosSaving] = useState(false);

  // Schools opt in to match photos (they hold the parents' consent).
  async function handlePhotosToggle(next: boolean) {
    setMessage(null);
    setError(null);
    setPhotosSaving(true);
    try {
      const res = await fetch(`/api/banks/${bank.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowMatchPhotos: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setPhotosAllowed(next);
      setMessage(t.dashboard.schoolPhotosSaved);
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setPhotosSaving(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/banks/${bank.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city,
          websiteUrl,
          descriptionRu,
          descriptionUz,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setMessage(t.dashboard.bankProfileSaved);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    const formData = new FormData(e.currentTarget);
    setUploading(true);
    try {
      const res = await fetch(`/api/banks/${bank.id}/logo`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(localizeApiError(data, t, t.common.actionFailed));
        return;
      }
      setMessage(t.dashboard.logoUploaded);
      announceSaved();
      router.refresh();
    } catch {
      setError(t.common.networkError);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <form
        onSubmit={handleSave}
        className="flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-8"
      >
        {message ? (
          <ToastBanner
            kind="success"
            message={message}
            onDismiss={() => setMessage(null)}
          />
        ) : null}
        {error ? (
          <ToastBanner
            kind="error"
            message={error}
            onDismiss={() => setError(null)}
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t.auth.city} htmlFor="bank-city">
            <CitySelect
              id="bank-city"
              value={city}
              onChange={setCity}
              locale={locale}
              t={t}
            />
          </Field>
          <Field label={t.auth.websiteUrl} htmlFor="bank-website">
            <Input
              id="bank-website"
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
            />
          </Field>
        </div>

        <Field label={t.dashboard.descriptionRuLabel} htmlFor="bank-desc-ru">
          <Textarea
            id="bank-desc-ru"
            value={descriptionRu}
            onChange={(e) => setDescriptionRu(e.target.value)}
          />
        </Field>

        <Field label={t.dashboard.descriptionUzLabel} htmlFor="bank-desc-uz">
          <Textarea
            id="bank-desc-uz"
            value={descriptionUz}
            onChange={(e) => setDescriptionUz(e.target.value)}
          />
        </Field>

        <div>
          <Button type="submit" loading={saving}>
            {saving ? t.common.loading : t.common.save}
          </Button>
        </div>
      </form>

      <form
        onSubmit={handleLogoUpload}
        className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-4"
      >
        <div className="flex items-center gap-4">
          <BankEmblem
            name={bank.name}
            shortName={bank.short_name}
            logoUrl={bank.logo_url}
            size="lg"
          />
          <div className="flex flex-col">
            <span className="font-display text-lg font-bold text-foreground">
              {bank.short_name}
            </span>
            <span className="text-sm text-muted-foreground">{bank.name}</span>
          </div>
        </div>

        <Field label={t.dashboard.logoUploadTitle} htmlFor="bank-logo-file">
          <Input
            id="bank-logo-file"
            name="file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            required
          />
        </Field>

        <Button type="submit" variant="secondary" loading={uploading}>
          {uploading ? t.common.loading : t.dashboard.uploadLogo}
        </Button>
      </form>

      {isSchool ? (
        <section
          aria-labelledby="school-photos-title"
          className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-surface p-6 lg:col-span-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="school-photos-title"
              className="font-display text-lg font-bold text-foreground"
            >
              {t.dashboard.schoolPhotosTitle}
            </h2>
            <Badge variant={photosAllowed ? "success" : "neutral"}>
              {photosAllowed
                ? t.dashboard.schoolPhotosOn
                : t.dashboard.schoolPhotosOff}
            </Badge>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t.dashboard.schoolPhotosBody}
          </p>
          <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] border border-border bg-background/60 p-3.5 text-sm leading-snug text-muted-foreground transition-colors hover:border-border-strong">
            <input
              type="checkbox"
              checked={photosAllowed}
              disabled={photosSaving}
              onChange={(e) => void handlePhotosToggle(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
            />
            <span>{t.dashboard.schoolPhotosAllow}</span>
          </label>
        </section>
      ) : null}
    </div>
  );
}
