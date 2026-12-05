import { localizedMetadata } from "@/i18n/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { absoluteUrl } from "@/lib/seo";
import type { Metadata } from "next";
import { getServerI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getMarraRankings,
  listDisciplines,
  listSeasonsWithStats,
  type MarraOrgTypeFilter,
  type MarraRankingsMode,
} from "@/lib/db/queries";
import { MarraRankingsClient } from "@/components/rankings/marra-rankings-client";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return localizedMetadata(
    {
      ru: { title: "Рейтинг вузов и компаний Узбекистана", description: "Официальный M-рейтинг MARRA: у университетов 50% спорт (Эло) и 50% олимпиады, у компаний и банков 100% спорт. Места, очки и изменения за сезон." },
      uz: { title: "Özbekiston universitetlari va kompaniyalari reytingi", description: "MARRA rasmiy M-reytingi: universitetlarda 50% sport (Elo) va 50% olimpiadalar, kompaniya va banklarda 100% sport. Örinlar, oçkolar va mavsumdagi özgarişlar." },
    },
    "/rankings"
  );
}

const VALID_MODES = new Set<MarraRankingsMode>([
  "overall",
  "sports",
  "academics",
  "discipline",
]);

const VALID_ORG_TYPES = new Set<MarraOrgTypeFilter>([
  "UNIVERSITY",
  "CORPORATE",
  "SCHOOL",
]);

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string;
    disciplineId?: string;
    discipline?: string;
    seasonId?: string;
    season?: string;
    orgType?: string;
  }>;
}) {
  const [{ locale, t }, sp, seasons, disciplinesRes, user] = await Promise.all([
    getServerI18n(),
    searchParams,
    listSeasonsWithStats(),
    listDisciplines({ onlyActive: true }),
    getCurrentUser(),
  ]);

  const rawMode = (sp.mode ?? "overall").trim().toLowerCase();
  const mode: MarraRankingsMode = VALID_MODES.has(rawMode as MarraRankingsMode)
    ? (rawMode as MarraRankingsMode)
    : "overall";

  const rawOrgType = (sp.orgType ?? "UNIVERSITY").trim().toUpperCase();
  const orgType: MarraOrgTypeFilter = VALID_ORG_TYPES.has(
    rawOrgType as MarraOrgTypeFilter
  )
    ? (rawOrgType as MarraOrgTypeFilter)
    : "UNIVERSITY";

  const requestedDiscipline = sp.disciplineId ?? sp.discipline;
  const fallbackDiscipline =
    disciplinesRes.grouped.SPORTS[0]?.slug ??
    disciplinesRes.grouped.ACADEMICS[0]?.slug;
  const disciplineId =
    mode === "discipline"
      ? (requestedDiscipline?.trim() || fallbackDiscipline)
      : undefined;

  const requestedSeason = sp.seasonId ?? sp.season;
  const seasonExists = requestedSeason
    ? seasons.some(
        (s) => s.id === requestedSeason || s.slug === requestedSeason
      )
    : false;
  const seasonId = seasonExists ? requestedSeason : undefined;

  const initialData = await getMarraRankings({
    mode,
    disciplineId,
    seasonId,
    orgType,
  });

  // The ranked list as schema.org ItemList, so answer engines can quote places.
  const rankingsLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: t.marra.rankings.title,
    numberOfItems: initialData.rankings.length,
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    itemListElement: initialData.rankings.slice(0, 50).map((entry) => ({
      "@type": "ListItem",
      position: entry.rank,
      name: `${entry.organizationName} — ${
        "overallScore" in entry ? entry.overallScore : entry.ratingM
      } M`,
      url: absoluteUrl(`/organizations/${entry.organizationSlug}`),
    })),
  };

  return (
    <div className="bsl-container py-10 sm:py-12">
      <JsonLd data={rankingsLd} />
      <div className="mb-8 flex flex-col gap-2.5 border-b border-border pb-7">
        <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
          {t.marra.rankings.title}
        </h1>
        <p className="max-w-[66ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
          {t.marra.rankings.subtitle}
        </p>
      </div>

      <MarraRankingsClient
        initialData={initialData}
        seasons={seasons}
        sportsDisciplines={disciplinesRes.grouped.SPORTS}
        academicsDisciplines={disciplinesRes.grouped.ACADEMICS}
        locale={locale}
        t={t}
        isSignedIn={Boolean(user)}
      />
    </div>
  );
}
