import type { Locale } from "@/i18n/config";

export const TASHKENT_TIMEZONE = "Asia/Tashkent";

export function formatTashkentDateTime(
  isoDate: string | Date | null | undefined,
  locale: Locale = "ru"
): string {
  if (!isoDate) {
    return locale === "uz" ? "E'lon qilinadi" : "Будет объявлено";
  }
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) {
    return locale === "uz" ? "E'lon qilinadi" : "Будет объявлено";
  }
  const intlLocale = locale === "uz" ? "uz-Latn-UZ" : "ru-RU";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: TASHKENT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatTashkentDate(
  isoDate: string | Date | null | undefined,
  locale: Locale = "ru"
): string {
  if (!isoDate) {
    return locale === "uz" ? "E'lon qilinadi" : "Будет объявлено";
  }
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) {
    return locale === "uz" ? "E'lon qilinadi" : "Будет объявлено";
  }
  const intlLocale = locale === "uz" ? "uz-Latn-UZ" : "ru-RU";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: TASHKENT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatTashkentTime(
  isoDate: string | Date | null | undefined,
  locale: Locale = "ru"
): string {
  if (!isoDate) return "--:--";
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) return "--:--";
  const intlLocale = locale === "uz" ? "uz-Latn-UZ" : "ru-RU";
  return new Intl.DateTimeFormat(intlLocale, {
    timeZone: TASHKENT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function slugify(input: string): string {
  const cyrillicMap: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh",
    з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
    п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
    ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };
  return input
    .toLowerCase()
    .split("")
    .map((ch) => cyrillicMap[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
