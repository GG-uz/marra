"use client";

import Link from "next/link";
import type { Dictionary } from "@/i18n/ru";

export function isUzLocale(t: Dictionary): boolean {
  return !/[А-Яа-яЁё]/.test(t.nav.login);
}

export function getLegalConsentError(t: Dictionary): string {
  return isUzLocale(t)
    ? "Davom etish uchun Foydalanish shartlari va Maxfiylik siyosatiga rozilik bildiring."
    : "Чтобы продолжить, подтвердите согласие с Пользовательским соглашением и Политикой конфиденциальности.";
}

export function LegalConsentCheckbox({
  id,
  checked,
  onChange,
  t,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  t: Dictionary;
}) {
  const isUz = isUzLocale(t);

  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] border border-border bg-background/60 p-3.5 text-sm leading-snug text-muted-foreground transition-colors hover:border-border-strong"
    >
      <input
        id={id}
        type="checkbox"
        required
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
      />
      <span>
        {isUz ? (
          <>
            Men{" "}
            <Link
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Foydalanish shartlari
            </Link>{" "}
            va{" "}
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Maxfiylik siyosati
            </Link>{" "}
            bilan tanishdim hamda shaxsga doir ma’lumotlarni qayta ishlashga roziman.
          </>
        ) : (
          <>
            Я принимаю{" "}
            <Link
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Пользовательское соглашение
            </Link>{" "}
            и{" "}
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Политику конфиденциальности
            </Link>{" "}
            и даю согласие на обработку персональных данных.
          </>
        )}
      </span>
    </label>
  );
}