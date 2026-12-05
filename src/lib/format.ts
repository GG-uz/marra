import type { Locale } from "@/i18n/config";

export const TASHKENT_TIMEZONE = "Asia/Tashkent";

const MONTHS_RU = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
] as const;

const MONTHS_UZ = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyn",
  "iyl",
  "avg",
  "sen",
  "okt",
  "noy",
  "dek",
] as const;

const TASHKENT_PARTS_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  timeZone: TASHKENT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function getTashkentParts(date: Date) {
  const parts = TASHKENT_PARTS_FORMATTER.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get("year") ?? "2026";
  const monthNum = Math.max(1, Math.min(12, Number(map.get("month") ?? "1")));
  const day = map.get("day") ?? "01";
  const hour = map.get("hour") ?? "00";
  const minute = map.get("minute") ?? "00";
  return {
    year,
    month: String(monthNum).padStart(2, "0"),
    monthIdx: monthNum - 1,
    day,
    hour,
    minute,
  };
}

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
  const p = getTashkentParts(date);
  const monthLabel =
    locale === "uz" ? MONTHS_UZ[p.monthIdx] : MONTHS_RU[p.monthIdx];
  return `${p.day} ${monthLabel} ${p.year}, ${p.hour}:${p.minute}`;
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
  const p = getTashkentParts(date);
  const monthLabel =
    locale === "uz" ? MONTHS_UZ[p.monthIdx] : MONTHS_RU[p.monthIdx];
  return `${p.day} ${monthLabel} ${p.year}`;
}

export function formatTashkentTime(
  isoDate: string | Date | null | undefined,
  _locale: Locale = "ru"
): string {
  void _locale;
  if (!isoDate) return "--:--";
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) return "--:--";
  const p = getTashkentParts(date);
  return `${p.hour}:${p.minute}`;
}

export function formatTashkentDateTimeInput(
  isoDate: string | Date | null | undefined
): string {
  if (!isoDate) return "";
  const date = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (Number.isNaN(date.getTime())) return "";
  const p = getTashkentParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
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

/**
 * Round names are stored once: built-in ones in English ("Rated Match"),
 * numbered ones as "Тур 3" / "Round 3" / "3-tur". Show them in the reader's language.
 */
export function displayRoundName(
  roundName: string,
  common: { roundNames: Record<string, string>; roundNumbered: string }
): string {
  const trimmed = roundName.trim();
  const known = common.roundNames[trimmed];
  if (known) return known;
  const numbered = trimmed.match(/^(?:тур|round)\s*(\d+)$/i) ?? trimmed.match(/^(\d+)\s*-\s*tur$/i);
  if (numbered) return common.roundNumbered.replace("{n}", numbered[1] ?? "");
  return roundName;
}

/**
 * Season names are stored once (usually "Сезон MARRA 2026"); show the common
 * "Сезон X" / "X mavsumi" pattern in the reader's language.
 */
export function displaySeasonName(name: string, locale: Locale): string {
  const trimmed = name.trim();
  const ru = trimmed.match(/^(?:сезон|season)\s+(.+)$/i);
  const uz = trimmed.match(/^(.+?)\s+mavsumi$/i);
  const core = ru?.[1] ?? uz?.[1];
  if (!core) return trimmed;
  return locale === "uz" ? `${core} mavsumi` : `Сезон ${core}`;
}
