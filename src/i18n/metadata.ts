import type { Metadata } from "next";
import { getServerLocale } from "@/i18n/server";
import { seoAlternates } from "@/lib/seo";

/**
 * Page metadata (tab title, description) in the visitor's language. Public
 * pages pass their `path` to also get canonical + hreflang links.
 */
export async function localizedMetadata(
  byLocale: {
    ru: Metadata;
    uz: Metadata;
  },
  path?: string
): Promise<Metadata> {
  const locale = await getServerLocale();
  const base = locale === "uz" ? byLocale.uz : byLocale.ru;
  return path ? { ...base, ...seoAlternates(path, locale) } : base;
}
