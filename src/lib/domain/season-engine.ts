import { MIN_RATING, START_RATING } from "@/lib/domain/elo-engine";

export const SEASON_RESET_BASE = START_RATING;
/** Share of the points above 2000 kept between academic years (15% burns). */
export const SEASON_RESET_RETENTION = 0.85;
export const SEASON_RESET_FLOOR = MIN_RATING;

export interface SeasonResetResult {
  ratingBefore: number;
  delta: number;
  ratingAfter: number;
}

/**
 * Between academic years everyone loses the same 15% of their points above
 * 2000 (PLAN.md 6.15): 7000 -> 6250, 3000 -> 2850. At or below 2000 nothing
 * changes.
 */
export function resetRating(oldRating: number): number {
  if (oldRating <= SEASON_RESET_BASE) return Math.max(SEASON_RESET_FLOOR, oldRating);
  const compressed = Math.round(
    SEASON_RESET_BASE + (oldRating - SEASON_RESET_BASE) * SEASON_RESET_RETENTION
  );
  return Math.max(SEASON_RESET_FLOOR, compressed);
}

/**
 * Computes full season reset delta payload suitable for writing to `rating_ledger`.
 */
export function computeSeasonReset(oldRating: number): SeasonResetResult {
  const ratingAfter = resetRating(oldRating);
  const delta = ratingAfter - oldRating;
  return {
    ratingBefore: oldRating,
    delta: delta === 0 ? 0 : delta,
    ratingAfter,
  };
}
