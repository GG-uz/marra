import { START_RATING } from "@/lib/domain/elo-engine";
import type { DisciplineCategory, MarraRankTier } from "@/types/domain";

// Launch period (Dec 2026): the owner removed the activity minimums so the first
// teams count from their very first rated result. One rated match (sports) or one
// completed olympiad (academics) makes a discipline active. To bring the original
// rule back: SPORTS_MIN_RATED_EVENTS = 3, ACADEMICS_MIN_PARTICIPATION_RATIO = 0.5.
export const SPORTS_MIN_RATED_EVENTS = 1;
export const ACADEMICS_MIN_PARTICIPATION_RATIO = 0;
export const ACADEMICS_MIN_RATED_EVENTS_FLOOR = 1;

export const QUALITY_WEIGHT = 0.6;
export const DIVERSITY_WEIGHT = 0.4;
export const CATEGORY_HALF_WEIGHT = 0.5;

export interface DisciplineActivityInput {
  disciplineId: string;
  category: DisciplineCategory;
  ratingM: number;
  ratedEventsCount: number;
  /**
   * Required for ACADEMICS disciplines to determine the 50% participation threshold
   * (`Math.max(1, Math.ceil(totalAvailableOlympiadsInDiscipline * 0.5))`).
   * Ignored for SPORTS disciplines (fixed threshold >= SPORTS_MIN_RATED_EVENTS).
   */
  totalAvailableOlympiadsInDiscipline?: number;
}

export interface OverallSeasonContext {
  /** Total active SPORTS disciplines in the season (denominator for SPORTS diversity) */
  totalSportsDisciplinesInSeason: number;
  /** Total active ACADEMICS disciplines in the season (denominator for ACADEMICS diversity) */
  totalAcademicsDisciplinesInSeason: number;
  /** Highest active SPORTS rating_m in the season (scaled via Math.max(START_RATING, max)) */
  maxSportsRatingInSeason: number;
  /** Highest active ACADEMICS rating_m in the season (scaled via Math.max(START_RATING, max)) */
  maxAcademicsRatingInSeason: number;
}

export interface CategoryScoreBreakdown {
  category: DisciplineCategory;
  activeDisciplinesCount: number;
  totalDisciplinesInCategory: number;
  activeDisciplineIds: string[];
  /** Arithmetic mean rating_m across active disciplines in this category (0 if none active) */
  qualityScore: number;
  /**
   * Diversity score normalized onto the exact same M-point scale:
   *   diversityScore = (activeDisciplinesCount / totalDisciplinesInCategory) * Math.max(START_RATING, maxCategoryRatingInSeason)
   */
  diversityScore: number;
  diversityScaleM: number;
  /** 0 if activeDisciplinesCount === 0; otherwise 0.6 * qualityScore + 0.4 * diversityScore */
  categoryScore: number;
}

export interface OrganizationOverallInput {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string;
  disciplines: readonly DisciplineActivityInput[];
  /**
   * Corporate organizations (banks, companies) are ranked on SPORTS only:
   * academic olympiads are a university-division feature.
   */
  sportsOnly?: boolean;
}

export interface OverallRankingResult {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string;
  sports: CategoryScoreBreakdown;
  academics: CategoryScoreBreakdown;
  /** Exact unrounded 0.5 * sports.categoryScore + 0.5 * academics.categoryScore */
  rawOverallScore: number;
  /** Rounded M-scale overall score */
  overallScore: number;
  rankTier: MarraRankTier;
}

export interface RankedOrganizationOverall extends OverallRankingResult {
  rank: number;
}

/**
 * Returns the minimum rated events required for a discipline to qualify as active in Overall.
 * - SPORTS: >= SPORTS_MIN_RATED_EVENTS (3) rated events
 * - ACADEMICS: >= Math.max(1, Math.ceil(totalAvailableOlympiadsInDiscipline * 0.5))
 */
export function getDisciplineActivityThreshold(
  category: DisciplineCategory,
  totalAvailableOlympiadsInDiscipline = 0
): number {
  if (category === "SPORTS") {
    return SPORTS_MIN_RATED_EVENTS;
  }
  const safeTotal = Math.max(0, totalAvailableOlympiadsInDiscipline);
  return Math.max(
    ACADEMICS_MIN_RATED_EVENTS_FLOOR,
    Math.ceil(safeTotal * ACADEMICS_MIN_PARTICIPATION_RATIO)
  );
}

export function isDisciplineActiveForOverall(
  input: DisciplineActivityInput
): boolean {
  const threshold = getDisciplineActivityThreshold(
    input.category,
    input.totalAvailableOlympiadsInDiscipline ?? 0
  );
  return input.ratedEventsCount >= threshold;
}

/**
 * Maps an M-point rating/score to the MARRA Rank Tier, on the 2000-start
 * scale (gains slow down above 4000, 7000 and 9000):
 * - Bronze:   < 2500
 * - Silver:   2500 – 3499
 * - Gold:     3500 – 4999
 * - Platinum: 5000 – 6999
 * - Diamond:  7000 – 8999
 * - Legend:   >= 9000
 */
export function getMarraRankTier(ratingM: number): MarraRankTier {
  if (ratingM >= 9000) return "Legend";
  if (ratingM >= 7000) return "Diamond";
  if (ratingM >= 5000) return "Platinum";
  if (ratingM >= 3500) return "Gold";
  if (ratingM >= 2500) return "Silver";
  return "Bronze";
}

/**
 * Computes one half (SPORTS or ACADEMICS) of an organization's Overall Rating.
 *
 * Deterministic formula:
 * - If activeDisciplinesCount === 0 -> categoryScore = 0
 * - Else:
 *     qualityScore   = avg(ratingM of active disciplines in category)
 *     diversityScale = Math.max(START_RATING, maxCategoryRatingInSeason)
 *     diversityScore = (activeDisciplinesCount / totalDisciplinesInCategory) * diversityScale
 *     categoryScore  = 0.6 * qualityScore + 0.4 * diversityScore
 */
export function computeCategoryHalfScore(params: {
  category: DisciplineCategory;
  disciplines: readonly DisciplineActivityInput[];
  totalDisciplinesInCategory: number;
  maxCategoryRatingInSeason: number;
}): CategoryScoreBreakdown {
  const {
    category,
    disciplines,
    totalDisciplinesInCategory,
    maxCategoryRatingInSeason,
  } = params;

  const active = disciplines.filter(
    (d) => d.category === category && isDisciplineActiveForOverall(d)
  );

  const diversityScaleM = Math.max(START_RATING, maxCategoryRatingInSeason);

  if (active.length === 0) {
    return {
      category,
      activeDisciplinesCount: 0,
      totalDisciplinesInCategory,
      activeDisciplineIds: [],
      qualityScore: 0,
      diversityScore: 0,
      diversityScaleM,
      categoryScore: 0,
    };
  }

  const qualityScore =
    active.reduce((sum, item) => sum + item.ratingM, 0) / active.length;

  const diversityRatio =
    totalDisciplinesInCategory > 0
      ? Math.min(1, active.length / totalDisciplinesInCategory)
      : 0;
  const diversityScore = diversityRatio * diversityScaleM;

  const categoryScore =
    QUALITY_WEIGHT * qualityScore + DIVERSITY_WEIGHT * diversityScore;

  return {
    category,
    activeDisciplinesCount: active.length,
    totalDisciplinesInCategory,
    activeDisciplineIds: active.map((d) => d.disciplineId),
    qualityScore,
    diversityScore,
    diversityScaleM,
    categoryScore,
  };
}

/**
 * Computes the combined MARRA Overall Rating for a single organization:
 *   overallScore = Math.round(0.5 * sportsScore + 0.5 * academicsScore)
 */
export function computeOrganizationOverall(
  org: OrganizationOverallInput,
  context: OverallSeasonContext
): OverallRankingResult {
  const sports = computeCategoryHalfScore({
    category: "SPORTS",
    disciplines: org.disciplines,
    totalDisciplinesInCategory: context.totalSportsDisciplinesInSeason,
    maxCategoryRatingInSeason: context.maxSportsRatingInSeason,
  });

  const academics = computeCategoryHalfScore({
    category: "ACADEMICS",
    disciplines: org.disciplines,
    totalDisciplinesInCategory: context.totalAcademicsDisciplinesInSeason,
    maxCategoryRatingInSeason: context.maxAcademicsRatingInSeason,
  });

  const rawOverallScore = org.sportsOnly
    ? sports.categoryScore
    : CATEGORY_HALF_WEIGHT * sports.categoryScore +
      CATEGORY_HALF_WEIGHT * academics.categoryScore;
  const overallScore = Math.round(rawOverallScore);

  return {
    organizationId: org.organizationId,
    organizationName: org.organizationName,
    organizationSlug: org.organizationSlug,
    sports,
    academics,
    rawOverallScore,
    overallScore,
    rankTier: getMarraRankTier(overallScore),
  };
}

/**
 * Computes and sorts the full Overall University Leaderboard for a season.
 * Tie-break order: overallScore (DESC) -> rawOverallScore (DESC) -> sportsScore (DESC)
 *                  -> academicsScore (DESC) -> organizationName (ASC).
 */
export function rankOrganizationsOverall(
  organizations: readonly OrganizationOverallInput[],
  context: OverallSeasonContext
): RankedOrganizationOverall[] {
  const computed = organizations.map((org) =>
    computeOrganizationOverall(org, context)
  );

  const sorted = computed.toSorted((a, b) => {
    if (b.overallScore !== a.overallScore) {
      return b.overallScore - a.overallScore;
    }
    if (b.rawOverallScore !== a.rawOverallScore) {
      return b.rawOverallScore - a.rawOverallScore;
    }
    if (b.sports.categoryScore !== a.sports.categoryScore) {
      return b.sports.categoryScore - a.sports.categoryScore;
    }
    if (b.academics.categoryScore !== a.academics.categoryScore) {
      return b.academics.categoryScore - a.academics.categoryScore;
    }
    return a.organizationName.localeCompare(b.organizationName);
  });

  return sorted.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}
