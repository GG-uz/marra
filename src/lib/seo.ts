import type { Metadata } from "next";
import type { Locale } from "@/i18n/config";
import { resolveSiteBaseUrl } from "@/lib/site-url";

/** Query parameter that selects the language of a page (`?lang=uz`). */
export const LOCALE_PARAM = "lang";
/** Request header the proxy uses to hand the `?lang=` choice to the render. */
export const LOCALE_HEADER = "x-marra-locale";

export const SITE_NAME = "MARRA";

/** Page URL in the given language: Russian is the default, Uzbek adds `?lang=uz`. */
export function localizedPath(path: string, locale: Locale): string {
  if (locale === "ru") return path;
  return `${path}${path.includes("?") ? "&" : "?"}${LOCALE_PARAM}=uz`;
}

export function absoluteUrl(path: string): string {
  return new URL(path, resolveSiteBaseUrl()).toString();
}

/**
 * Canonical + hreflang for a public page. The canonical points to the version
 * the visitor is reading, the alternates list both languages. (Only
 * `alternates`: a page-level `openGraph` would replace the layout's whole
 * Open Graph block, image included.)
 */
export function seoAlternates(
  path: string,
  locale: Locale
): Pick<Metadata, "alternates"> {
  return {
    alternates: {
      canonical: localizedPath(path, locale),
      languages: {
        ru: localizedPath(path, "ru"),
        uz: localizedPath(path, "uz"),
        "x-default": path,
      },
    },
  };
}

/** Sitemap `alternates` block for a path. */
export function sitemapAlternates(path: string) {
  return {
    languages: {
      ru: absoluteUrl(localizedPath(path, "ru")),
      uz: absoluteUrl(localizedPath(path, "uz")),
    },
  };
}

/** The MARRA league itself, referenced from other JSON-LD blocks. */
export function marraOrganizationRef() {
  return {
    "@type": "SportsOrganization",
    "@id": absoluteUrl("/#organization"),
    name: SITE_NAME,
    url: absoluteUrl("/"),
  };
}

export interface EventVenue {
  name: string | null;
  city?: string | null;
  address?: string | null;
}

/**
 * `location` for a SportsEvent. Google treats an event without `location` as
 * invalid, so when no venue is known it falls back to the country the league
 * plays in (true for every MARRA event) rather than leaving the field out.
 */
export function eventLocationJsonLd(venues: EventVenue[]) {
  const seen = new Set<string>();
  const places = venues
    .filter((v): v is EventVenue & { name: string } => Boolean(v.name))
    .filter((v) => {
      const key = `${v.name}|${v.city ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((v) => ({
      "@type": "Place",
      name: v.name,
      address: {
        "@type": "PostalAddress",
        ...(v.address ? { streetAddress: v.address } : {}),
        ...(v.city ? { addressLocality: v.city } : {}),
        addressCountry: "UZ",
      },
    }));
  if (places.length === 1) return places[0];
  if (places.length > 1) return places;
  return {
    "@type": "Place",
    name: "Uzbekistan",
    address: { "@type": "PostalAddress", addressCountry: "UZ" },
  };
}

export function breadcrumbJsonLd(
  items: { name: string; path: string }[]
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}
