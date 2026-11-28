import type { MatchType } from "@/types/domain";

export const START_RATING = 1000;
export const MIN_RATING = 500;
export const K_FRIENDLY = 32;
export const K_CHAMPIONSHIP = 48;
export const LOSS_DAMPING = 0.5;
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
  kFactor: number;
  homeExpected: number;
  awayExpected: number;
  homeBefore: number;
  awayBefore: number;
  /** Unclamped rounded delta (with soft-loss damping when negative) */
  homeRawRoundedDelta: number;
  /** Unclamped rounded delta (with soft-loss damping when negative) */
  awayRawRoundedDelta: number;
  /** Effective applied delta respecting the MIN_RATING floor (homeAfter - homeBefore) */
  homeDelta: number;
  /** Effective applied delta respecting the MIN_RATING floor (awayAfter - awayBefore) */
  awayDelta: number;
  homeAfter: number;
  awayAfter: number;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * Classic Elo expected score: E = 1 / (1 + 10^((R_opp - R_self) / 400)).
 */
export function expectedScore(selfRating: number, opponentRating: number): number {
  return 1 / (1 + Math.pow(10, (opponentRating - selfRating) / 400));
}

export function kFactorForMatchType(matchType: MatchType): number {
  switch (matchType) {
    case "FRIENDLY":
      return K_FRIENDLY;
    case "CHAMPIONSHIP":
      return K_CHAMPIONSHIP;
    case "QUALIFICATION":
      return 0;
  }
}

/**
 * Pure MARRA Elo calculation (no margin-of-victory bonus).
 *
 * Rules:
 * - QUALIFICATION matches or `isRated === false` always produce delta = 0 for both sides.
 * - E = 1 / (1 + 10^((R_opp - R_self) / 400))
 * - rawDelta = K * (S - E)
 * - Soft loss damping: if rawDelta < 0 -> Math.round(rawDelta * 0.5), else Math.round(rawDelta).
 * - Floor clamp: ratingAfter = Math.max(MIN_RATING, ratingBefore + computedDelta).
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

  const kFactor = kFactorForMatchType(matchType);
  const homeActual = outcome === "HOME_WIN" ? 1 : outcome === "DRAW" ? 0.5 : 0;
  const awayActual = outcome === "AWAY_WIN" ? 1 : outcome === "DRAW" ? 0.5 : 0;

  const homeRaw = kFactor * (homeActual - homeExpected);
  const awayRaw = kFactor * (awayActual - awayExpected);

  const homeRawRoundedDelta = normalizeZero(
    homeRaw < 0 ? Math.round(homeRaw * LOSS_DAMPING) : Math.round(homeRaw)
  );
  const awayRawRoundedDelta = normalizeZero(
    awayRaw < 0 ? Math.round(awayRaw * LOSS_DAMPING) : Math.round(awayRaw)
  );

  const homeAfter = Math.max(MIN_RATING, homeRating + homeRawRoundedDelta);
  const awayAfter = Math.max(MIN_RATING, awayRating + awayRawRoundedDelta);

  return {
    applied: true,
    kFactor,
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
