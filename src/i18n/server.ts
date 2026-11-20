import { cookies } from "next/headers";
import { cache } from "react";
import {
  LOCALE_COOKIE_NAME,
  normalizeLocale,
  type Locale,
} from "@/i18n/config";
import { ru, type Dictionary } from "@/i18n/ru";
import { uz } from "@/i18n/uz";

export const getServerLocale = cache(async (): Promise<Locale> => {
  const cookieStore = await cookies();
  return normalizeLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);
});

export function getDictionary(locale: Locale): Dictionary {
  return locale === "uz" ? uz : ru;
}

export async function getServerI18n(): Promise<{
  locale: Locale;
  t: Dictionary;
}> {
  const locale = await getServerLocale();
  return { locale, t: getDictionary(locale) };
}
