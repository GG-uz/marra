import type { MatchType } from "@/types/domain";

// MARRA match points (owner decisions, PLAN.md 6.12-6.14, halved Dec 2026).
// Accumulative: everyone starts at 1000, a win is worth about +150, a draw
// +40, a loss about -75; beating a stronger side pays more, losing to a
// weaker one costs more. Gains shrink above 3000 and a lot above 6000; losses
// never do. No ceiling.
export const START_RATING = 1000;
export const MIN_RATING = 500;
export const WIN_POINTS = 150;
export const DRAW_POINTS = 40;
export const LOSS_POINTS = 75;
/** Strength multiplier bounds: a win pays 63..188, a loss costs 31..94. */
export const STRENGTH_MIN = 5 / 12;
export const STRENGTH_MAX = 5 / 4;
/** Rating gap scale for "stronger / weaker" (5x the classic 400 Elo scale). */
export const STRENGTH_SCALE = 2000;
/** Gains above these ratings are multiplied (losses stay full). */
export const GAIN_SLOWDOWN_STEPS: readonly { above: number; factor: number }[] = [
  { above: 6000, factor: 0.1 },
  { above: 3000, factor: 0.5 },
];
export const ANTI_FARM_MIN_INTERVENING_MATCHES = 2;

export type EloMatchOutcome = "HOME_WIN" | "DRAW" | "AWAY_WIN";

export interface EloMatchInput {
  homeRating: number;
  awayRating: number;
  outcome: EloMatchOutcome;
  matchType: MatchType;
  isRated: boolean;
}

export interface EloMatchResult {
  applied: boolean;
  /** Base points of a win (WIN_POINTS) when rated, 0 otherwise. Kept under the old name for the ledger. */
  kFactor: number;
  homeExpected: number;
  awayExpected: number;
  homeBefore: number;
  awayBefore: number;
  /** Points before the MIN_RATING floor */
  homeRawRoundedDelta: number;
  /** Points before the MIN_RATING floor */
  awayRawRoundedDelta: number;
  /** Applied change respecting the MIN_RATING floor (homeAfter - homeBefore) */
  homeDelta: number;
  /** Applied change respecting the MIN_RATING floor (awayAfter - awayBefore) */
  awayDelta: number;
  homeAfter: number;
  awayAfter: number;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** Chance-to-win style estimate, 0..1; 0.5 for equal ratings. */
export function expectedScore(selfRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - selfRating) / STRENGTH_SCALE));
}

function clampStrength(value: number): number {
  return Math.min(STRENGTH_MAX, Math.max(STRENGTH_MIN, value));
}

/** Multiplier applied to a gain for a side currently at `rating`. */
export function gainSlowdownFactor(rating: number): number {
  for (const step of GAIN_SLOWDOWN_STEPS) {
    if (rating > step.above) return step.factor;
  }
  return 1;
}

/** Points one side gets for a result (before the floor). */
export function matchPoints(
  selfRating: number,
  opponentRating: number,
  result: "WIN" | "DRAW" | "LOSS"
): number {
  const expected = expectedScore(selfRating, opponentRating);
  if (result === "LOSS") {
    return -Math.round(LOSS_POINTS * clampStrength(2 * expected));
  }
  const base = result === "WIN" ? WIN_POINTS : DRAW_POINTS;
  return Math.round(
    base * clampStrength(2 * (1 - expected)) * gainSlowdownFactor(selfRating)
  );
}

/**
 * MARRA match points. QUALIFICATION matches and unrated matches change nothing.
 * Friendly and championship matches are worth the same. No goal bonuses.
 */
export function calculateEloMatch(input: EloMatchInput): EloMatchResult {
  const { homeRating, awayRating, outcome, matchType, isRated } = input;
  const homeExpected = expectedScore(homeRating, awayRating);
  const awayExpected = expectedScore(awayRating, homeRating);

  if (matchType === "QUALIFICATION" || !isRated) {
    return {
      applied: false,
      kFactor: 0,
      homeExpected,
      awayExpected,
      homeBefore: homeRating,
      awayBefore: awayRating,
      homeRawRoundedDelta: 0,
      awayRawRoundedDelta: 0,
      homeDelta: 0,
      awayDelta: 0,
      homeAfter: homeRating,
      awayAfter: awayRating,
    };
  }

  const homeResult = outcome === "HOME_WIN" ? "WIN" : outcome === "DRAW" ? "DRAW" : "LOSS";
  const awayResult = outcome === "AWAY_WIN" ? "WIN" : outcome === "DRAW" ? "DRAW" : "LOSS";
  const homeRawRoundedDelta = normalizeZero(matchPoints(homeRating, awayRating, homeResult));
  const awayRawRoundedDelta = normalizeZero(matchPoints(awayRating, homeRating, awayResult));

  const homeAfter = Math.max(MIN_RATING, homeRating + homeRawRoundedDelta);
  const awayAfter = Math.max(MIN_RATING, awayRating + awayRawRoundedDelta);

  return {
    applied: true,
    kFactor: WIN_POINTS,
    homeExpected,
    awayExpected,
    homeBefore: homeRating,
    awayBefore: awayRating,
    homeRawRoundedDelta,
    awayRawRoundedDelta,
    homeDelta: normalizeZero(homeAfter - homeRating),
    awayDelta: normalizeZero(awayAfter - awayRating),
    homeAfter,
    awayAfter,
  };
}

function hasEnoughInterveningMatches(
  recentOpponentIdsMostRecentFirst: readonly string[],
  selfOrgId: string,
  targetOpponentId: string
): boolean {
  const lastMeetingIndex = recentOpponentIdsMostRecentFirst.indexOf(targetOpponentId);
  if (lastMeetingIndex === -1) {
    // No recent rated match against this opponent -> allowed
    return true;
  }

  // Count rated matches played against other opponents since the last meeting
  let otherMatchesCount = 0;
  for (let i = 0; i < lastMeetingIndex; i += 1) {
    const oppId = recentOpponentIdsMostRecentFirst[i];
    if (oppId && oppId !== targetOpponentId && oppId !== selfOrgId) {
      otherMatchesCount += 1;
    }
  }
  return otherMatchesCount >= ANTI_FARM_MIN_INTERVENING_MATCHES;
}

/**
 * Anti-farming guard for rated matches.
 *
 * Expects `recentOpponentIdsA` and `recentOpponentIdsB` ordered MOST-RECENT-FIRST
 * (index 0 = most recent rated opponent, matching SQL `ORDER BY created_at DESC`).
 *
 * Returns `false` if:
 * - `orgA === orgB` (or either is empty), OR
 * - Since the last rated match between `orgA` and `orgB`, at least one of the two
 *   organizations has played fewer than 2 rated matches against other opponents.
 */
export function canMatchBeRated(
  recentOpponentIdsA: readonly string[],
  recentOpponentIdsB: readonly string[],
  orgA: string,
  orgB: string
): boolean {
  if (!orgA || !orgB || orgA === orgB) {
    return false;
  }

  return (
    hasEnoughInterveningMatches(recentOpponentIdsA, orgA, orgB) &&
    hasEnoughInterveningMatches(recentOpponentIdsB, orgB, orgA)
  );
}
