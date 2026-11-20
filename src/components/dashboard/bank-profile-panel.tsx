"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n/ru";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { BankEmblem } from "@/components/league/bank-emblem";

export function BankProfilePanel({
  bank,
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
  };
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Update failed");
        return;
      }
      setMessage(t.dashboard.bankProfileSaved);
      router.refresh();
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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Logo upload failed");
        return;
      }
      setMessage(t.dashboard.bankProfileSaved);
      router.refresh();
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
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-success)]/40 bg-[var(--color-success-bg)] px-4 py-3 text-sm text-[var(--color-success)]">
            {message}
          </div>
        ) : null}
        {error ? (
          <div
            role="alert"
            className="rounded-[var(--radius-sm)] border border-[var(--color-danger)]/40 bg-[var(--color-danger-bg)] px-4 py-3 text-sm text-[var(--color-danger)]"
          >
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t.auth.city} htmlFor="bank-city">
            <Input
              id="bank-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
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

        <Field label="Описание (RU)" htmlFor="bank-desc-ru">
          <Textarea
            id="bank-desc-ru"
            value={descriptionRu}
            onChange={(e) => setDescriptionRu(e.target.value)}
          />
        </Field>

        <Field label="Tavsif (UZ)" htmlFor="bank-desc-uz">
          <Textarea
            id="bank-desc-uz"
            value={descriptionUz}
            onChange={(e) => setDescriptionUz(e.target.value)}
          />
        </Field>

        <div>
          <Button type="submit" disabled={saving}>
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

        <Button type="submit" variant="secondary" disabled={uploading}>
          {uploading ? t.common.loading : t.dashboard.uploadLogo}
        </Button>
      </form>
    </div>
  );
}
