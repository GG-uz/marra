import type { Locale } from "@/i18n/config";

export interface CityOption {
  /** Canonical value persisted in PostgreSQL (matches the legacy English spelling). */
  value: string;
  ru: string;
  uz: string;
}

export const DEFAULT_CITY = "Tashkent";

/**
 * Canonical city catalog for Uzbekistan.
 *
 * `value` intentionally keeps the historical English spelling used by the
 * database defaults and seed data ("Tashkent", "Samarkand", ...) so existing
 * organization and venue rows stay valid. Localized labels are presentation
 * only and must never be written back to the database.
 */
export const CITY_OPTIONS: readonly CityOption[] = [
  { value: "Tashkent", ru: "Ташкент", uz: "Toşkent" },
  { value: "Samarkand", ru: "Самарканд", uz: "Samarqand" },
  { value: "Bukhara", ru: "Бухара", uz: "Buxoro" },
  { value: "Andijan", ru: "Андижан", uz: "Andijon" },
  { value: "Namangan", ru: "Наманган", uz: "Namangan" },
  { value: "Fergana", ru: "Фергана", uz: "Farğona" },
  { value: "Nukus", ru: "Нукус", uz: "Nukus" },
  { value: "Karshi", ru: "Карши", uz: "Qarşi" },
  { value: "Termez", ru: "Термез", uz: "Termiz" },
  { value: "Urgench", ru: "Ургенч", uz: "Urganç" },
  { value: "Jizzakh", ru: "Джизак", uz: "Jizzax" },
  { value: "Navoiy", ru: "Навои", uz: "Navoiy" },
  { value: "Gulistan", ru: "Гулистан", uz: "Guliston" },
  { value: "Chirchiq", ru: "Чирчик", uz: "Çirçiq" },
  { value: "Almalyk", ru: "Алмалык", uz: "Olmaliq" },
  { value: "Angren", ru: "Ангрен", uz: "Angren" },
  { value: "Kokand", ru: "Коканд", uz: "Qöqon" },
  { value: "Margilan", ru: "Маргилан", uz: "Marğilon" },
];

export const CITY_VALUES: readonly string[] = CITY_OPTIONS.map(
  (city) => city.value
);

/** Normalizes spelling variants (apostrophes, diacritics, casing) for lookup. */
function normalizeCityKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ʼʻ‘’']/g, "")
    .replace(/\s+/g, " ");
}

const CITY_LOOKUP = new Map<string, CityOption>();

for (const city of CITY_OPTIONS) {
  for (const alias of [city.value, city.ru, city.uz]) {
    CITY_LOOKUP.set(normalizeCityKey(alias), city);
  }
}

// Common transliteration variants seen in imported/legacy data.
const CITY_ALIASES: Record<string, string> = {
  fargona: "Fergana",
  "fargona shahri": "Fergana",
  qoqon: "Kokand",
  margilon: "Margilan",
  urganch: "Urgench",
  buxoro: "Bukhara",
  jizzax: "Jizzakh",
  guliston: "Gulistan",
  olmaliq: "Almalyk",
  qarshi: "Karshi",
  termiz: "Termez",
  toshkent: "Tashkent",
  toskent: "Tashkent",
  chirchiq: "Chirchiq",
};

for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
  const city = CITY_OPTIONS.find((option) => option.value === canonical);
  if (city) CITY_LOOKUP.set(normalizeCityKey(alias), city);
}

export function isKnownCity(city: string | null | undefined): boolean {
  if (!city) return false;
  return CITY_LOOKUP.has(normalizeCityKey(city));
}

/**
 * Returns a localized label for a known city and the original string for
 * custom/unknown values, so free-form legacy records are never rewritten.
 */
export function formatCityName(
  city: string | null | undefined,
  locale: Locale
): string {
  const raw = city?.trim() ?? "";
  if (!raw) return "";
  const match = CITY_LOOKUP.get(normalizeCityKey(raw));
  if (!match) return raw;
  return locale === "uz" ? match.uz : match.ru;
}
