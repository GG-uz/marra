export const LOCALES = ["ru", "uz"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ru";
export const LOCALE_COOKIE_NAME = "bsl_locale";

export function normalizeLocale(value: string | undefined | null): Locale {
  if (value === "uz") return "uz";
  return "ru";
}
