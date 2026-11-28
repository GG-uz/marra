import { MIN_RATING, START_RATING } from "@/lib/domain/elo-engine";

export const SEASON_RESET_BASE = START_RATING;
export const SEASON_RESET_RETENTION = 0.3;
export const SEASON_RESET_FLOOR = MIN_RATING;

export interface SeasonResetResult {
  ratingBefore: number;
  delta: number;
  ratingAfter: number;
}

/**
 * Soft seasonal rating compression toward the base 1000 M anchor (retaining 30% of offset):
 *   resetRating(oldRating) = Math.max(500, Math.round(1000 + (oldRating - 1000) * 0.3))
 */
export function resetRating(oldRating: number): number {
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
