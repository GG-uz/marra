import { describe, expect, it } from "vitest";
import { computeSeasonReset, resetRating } from "@/lib/domain/season-engine";

describe("MARRA Season Engine — Soft 30% Reset", () => {
  it("compresses ratings toward 1000 M retaining 30% of offset", () => {
    expect(resetRating(1000)).toBe(1000);
    expect(resetRating(1500)).toBe(1150);
    expect(resetRating(2000)).toBe(1300);
    expect(resetRating(1125)).toBe(1038); // round(1000 + 37.5) = 1038
    expect(resetRating(800)).toBe(940);
    expect(resetRating(500)).toBe(850);
  });

  it("never drops below the 500 M floor even for extreme synthetic negative inputs", () => {
    expect(resetRating(-1000)).toBe(500);
    expect(resetRating(-5000)).toBe(500);
  });

  it("computes consistent ledger deltas (ratingBefore + delta === ratingAfter)", () => {
    const res = computeSeasonReset(1600);
    expect(res).toEqual({
      ratingBefore: 1600,
      delta: -420,
      ratingAfter: 1180,
    });
    expect(res.ratingBefore + res.delta).toBe(res.ratingAfter);

    const unchanged = computeSeasonReset(1000);
    expect(unchanged.delta).toBe(0);
    expect(Object.is(unchanged.delta, -0)).toBe(false);
  });
});
