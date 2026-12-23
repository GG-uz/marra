import type { DisciplineCategory, MarraRankTier } from "@/types/domain";

// A sport counts toward the overall rating from its first rated match, an
// olympiad discipline (schools) from its first completed olympiad. The former
// 3-match minimum is off until about March 2027 (owner, 23 Dec 2026): to bring
// it back set 3 here and restore the texts (ru.ts, uz.ts, llms.txt).
export const SPORTS_MIN_RATED_EVENTS = 1;
export const ACADEMICS_MIN_PARTICIPATION_RATIO = 0;
export const ACADEMICS_MIN_RATED_EVENTS_FLOOR = 1;

/**
 * Overall = 50% of the sum of the ratings of every counted discipline
 * (owner, Dec 2026): each extra sport played adds points, one sport alone
 * gives half its rating.
 */
export const OVERALL_SUM_SHARE = 0.5;

export interface DisciplineActivityInput {
  disciplineId: string;
  category: DisciplineCategory;
  ratingM: number;
  ratedEventsCount: number;
  /** For ACADEMICS: completed olympiads in the discipline this season. */
  totalAvailableOlympiadsInDiscipline?: number;
}

export interface OverallSeasonContext {
  /** Sports played (a rated result) in the division this season, for display. */
  totalSportsDisciplinesInSeason: number;
  /** Olympiad disciplines in the season, for display. */
  totalAcademicsDisciplinesInSeason: number;
}

export interface CategoryScoreBreakdown {
  category: DisciplineCategory;
  activeDisciplinesCount: number;
  totalDisciplinesInCategory: number;
  activeDisciplineIds: string[];
  /** Sum of rating_m over the counted disciplines of this category */
  sumRatingM: number;
  /** OVERALL_SUM_SHARE * sumRatingM (0 if nothing counts) */
  categoryScore: number;
}

export interface OrganizationOverallInput {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string;
  disciplines: readonly DisciplineActivityInput[];
  /** Universities and corporates: olympiads are not added (schools only). */
  sportsOnly?: boolean;
}

export interface OverallRankingResult {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string;
  sports: CategoryScoreBreakdown;
  academics: CategoryScoreBreakdown;
  /** Exact unrounded overall score */
  rawOverallScore: number;
  /** Rounded overall score */
  overallScore: number;
  rankTier: MarraRankTier;
}

export interface RankedOrganizationOverall extends OverallRankingResult {
  rank: number;
}

/**
 * Returns the minimum rated events required for a discipline to qualify as active in Overall.
 * - SPORTS: >= SPORTS_MIN_RATED_EVENTS rated events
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
 * Maps an M-point rating/score to the MARRA Rank Tier, on the 1000-start
 * scale (gains slow down above 3000 and 6000):
 * - Bronze:   < 1250
 * - Silver:   1250 – 1999
 * - Gold:     2000 – 2999
 * - Platinum: 3000 – 4499
 * - Diamond:  4500 – 5999
 * - Legend:   >= 6000
 */
export function getMarraRankTier(ratingM: number): MarraRankTier {
  if (ratingM >= 6000) return "Legend";
  if (ratingM >= 4500) return "Diamond";
  if (ratingM >= 3000) return "Platinum";
  if (ratingM >= 2000) return "Gold";
  if (ratingM >= 1250) return "Silver";
  return "Bronze";
}

/** Score of one category: 50% of the sum of its counted disciplines. */
export function computeCategoryHalfScore(params: {
  category: DisciplineCategory;
  disciplines: readonly DisciplineActivityInput[];
  totalDisciplinesInCategory: number;
}): CategoryScoreBreakdown {
  const { category, disciplines, totalDisciplinesInCategory } = params;
  const active = disciplines.filter(
    (d) => d.category === category && isDisciplineActiveForOverall(d)
  );
  const sumRatingM = active.reduce((sum, item) => sum + item.ratingM, 0);
  return {
    category,
    activeDisciplinesCount: active.length,
    totalDisciplinesInCategory,
    activeDisciplineIds: active.map((d) => d.disciplineId),
    sumRatingM,
    categoryScore: OVERALL_SUM_SHARE * sumRatingM,
  };
}

/**
 * Overall score of one organization: 50% of the sum of the ratings of all
 * counted sports, plus (schools only) 50% of the sum of olympiad ratings.
 */
export function computeOrganizationOverall(
  org: OrganizationOverallInput,
  context: OverallSeasonContext
): OverallRankingResult {
  const sports = computeCategoryHalfScore({
    category: "SPORTS",
    disciplines: org.disciplines,
    totalDisciplinesInCategory: context.totalSportsDisciplinesInSeason,
  });

  const academics = computeCategoryHalfScore({
    category: "ACADEMICS",
    disciplines: org.sportsOnly ? [] : org.disciplines,
    totalDisciplinesInCategory: context.totalAcademicsDisciplinesInSeason,
  });

  const rawOverallScore = sports.categoryScore + academics.categoryScore;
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
