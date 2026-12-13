import { describe, expect, it } from "vitest";
import { computeSeasonReset, resetRating } from "@/lib/domain/season-engine";

describe("MARRA season carry-over — 15% of the points above 1000 burn", () => {
  it("matches the owner's examples on the 1000 scale", () => {
    expect(resetRating(4000)).toBe(3550);
    expect(resetRating(3000)).toBe(2700);
    expect(resetRating(2000)).toBe(1850);
  });

  it("leaves 1000 and below unchanged, never under the 500 floor", () => {
    expect(resetRating(1000)).toBe(1000);
    expect(resetRating(750)).toBe(750);
    expect(resetRating(-50)).toBe(500);
  });

  it("computes consistent ledger deltas (ratingBefore + delta === ratingAfter)", () => {
    const res = computeSeasonReset(1600);
    expect(res).toEqual({ ratingBefore: 1600, delta: -90, ratingAfter: 1510 });
    const unchanged = computeSeasonReset(1000);
    expect(unchanged.delta).toBe(0);
    expect(Object.is(unchanged.delta, -0)).toBe(false);
  });
});
