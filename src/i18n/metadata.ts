import type { Metadata } from "next";
import { getServerLocale } from "@/i18n/server";

/** Page metadata (tab title, description) in the visitor's language. */
export async function localizedMetadata(byLocale: {
  ru: Metadata;
  uz: Metadata;
}): Promise<Metadata> {
  const locale = await getServerLocale();
  return locale === "uz" ? byLocale.uz : byLocale.ru;
}
