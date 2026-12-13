import { describe, expect, it } from "vitest";
import { computeSeasonReset, resetRating } from "@/lib/domain/season-engine";

describe("MARRA season carry-over — 15% of the points above 2000 burn", () => {
  it("matches the owner's examples", () => {
    expect(resetRating(7000)).toBe(6250);
    expect(resetRating(5000)).toBe(4550);
    expect(resetRating(3000)).toBe(2850);
  });

  it("leaves 2000 and below unchanged, never under the 1000 floor", () => {
    expect(resetRating(2000)).toBe(2000);
    expect(resetRating(1500)).toBe(1500);
    expect(resetRating(-50)).toBe(1000);
  });

  it("computes consistent ledger deltas (ratingBefore + delta === ratingAfter)", () => {
    const res = computeSeasonReset(2600);
    expect(res).toEqual({ ratingBefore: 2600, delta: -90, ratingAfter: 2510 });
    const unchanged = computeSeasonReset(2000);
    expect(unchanged.delta).toBe(0);
    expect(Object.is(unchanged.delta, -0)).toBe(false);
  });
});
