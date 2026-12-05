import type { MetadataRoute } from "next";
import {
  listPublicBanks,
  listStandaloneMatches,
  listTournaments,
} from "@/lib/db/queries";
import { sitemapAlternates } from "@/lib/seo";
import { resolveSiteBaseUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = resolveSiteBaseUrl().origin;
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${origin}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/rankings`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${origin}/tournaments`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${origin}/organizations`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${origin}/for-organizations`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${origin}/register`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];

  try {
    const [tournaments, organizations, matches] = await Promise.all([
      listTournaments(),
      listPublicBanks(),
      listStandaloneMatches({ limit: 500 }),
    ]);

    const tournamentEntries: MetadataRoute.Sitemap = tournaments
      .filter((trn) => !trn.archivedAt)
      .map((trn) => ({
        url: `${origin}/tournaments/${trn.slug}`,
        lastModified: trn.completedAt
          ? new Date(trn.completedAt)
          : trn.startsAt
            ? new Date(trn.startsAt)
            : now,
        changeFrequency: trn.status === "ACTIVE" ? "daily" : "weekly",
        priority: trn.status === "ACTIVE" ? 0.8 : 0.7,
      }));

    const organizationEntries: MetadataRoute.Sitemap = organizations.map(
      (org) => ({
        url: `${origin}/organizations/${org.slug}`,
        lastModified: org.verifiedAt ? new Date(org.verifiedAt) : now,
        changeFrequency: "weekly",
        priority: 0.7,
      })
    );

    const matchEntries: MetadataRoute.Sitemap = matches
      .filter((m) => m.status === "FINISHED")
      .map((m) => ({
        url: `${origin}/matches/${m.id}`,
        lastModified: m.scheduledAt ? new Date(m.scheduledAt) : now,
        changeFrequency: "monthly",
        priority: 0.5,
      }));

    return withLanguages(origin, [
      ...staticEntries,
      ...tournamentEntries,
      ...organizationEntries,
      ...matchEntries,
    ]);
  } catch {
    return withLanguages(origin, staticEntries);
  }
}

/** Every URL also lists its Russian and Uzbek (`?lang=uz`) versions. */
function withLanguages(
  origin: string,
  entries: MetadataRoute.Sitemap
): MetadataRoute.Sitemap {
  return entries.map((entry) => ({
    ...entry,
    alternates: sitemapAlternates(entry.url.slice(origin.length) || "/"),
  }));
}
