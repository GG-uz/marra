import { describe, expect, it } from "vitest";
import {
  NON_ELO_TIER_PRESETS,
  computeNonEloTournamentAwards,
  getTierRankingPolicy,
  pointsForPlacement,
} from "@/lib/domain/non-elo-engine";

describe("MARRA Non-Elo Tournament Engine", () => {
  it("provides exact tier presets for LOCAL, CITY, and NATIONAL", () => {
    expect(NON_ELO_TIER_PRESETS.LOCAL).toMatchObject({
      champion: 100,
      runnerUp: 60,
      thirdPlace: 40,
      fourthPlace: 20,
      participant: 10,
      maxCountedTeamsPerBank: 1,
      tier: "LOCAL",
    });

    expect(NON_ELO_TIER_PRESETS.CITY).toMatchObject({
      champion: 175,
      runnerUp: 110,
      thirdPlace: 75,
      fourthPlace: 35,
      participant: 15,
      maxCountedTeamsPerBank: 1,
      tier: "CITY",
    });

    expect(NON_ELO_TIER_PRESETS.NATIONAL).toMatchObject({
      champion: 250,
      runnerUp: 150,
      thirdPlace: 100,
      fourthPlace: 50,
      participant: 25,
      maxCountedTeamsPerBank: 1,
      tier: "NATIONAL",
    });
  });

  it("awards points by tier, preserves immutable policySnapshot, and enforces 1 award per organization (best placement)", () => {
    // Unsorted placements with duplicate organization entries (teamId optional for academic olympiads)
    const awards = computeNonEloTournamentAwards(
      [
        { organizationId: "uni-inha", placement: 4 },
        { organizationId: "uni-team", placement: 5 },
        { organizationId: "uni-inha", placement: 1 }, // best placement for INHA must win
        { organizationId: "uni-tuit", placement: 2 },
        { organizationId: "uni-nuuz", placement: 3 },
        { organizationId: "uni-wiut", placement: 4 },
        { organizationId: "uni-mdis", placement: 7 },
      ],
      "NATIONAL"
    );

    expect(awards).toHaveLength(6);
    expect(awards.find((a) => a.organizationId === "uni-inha")).toMatchObject({
      placement: 1,
      pointsAwarded: 250,
      teamId: null,
    });
    expect(awards.find((a) => a.organizationId === "uni-tuit")?.pointsAwarded).toBe(150);
    expect(awards.find((a) => a.organizationId === "uni-nuuz")?.pointsAwarded).toBe(100);
    expect(awards.find((a) => a.organizationId === "uni-wiut")?.pointsAwarded).toBe(50);
    expect(awards.find((a) => a.organizationId === "uni-team")?.pointsAwarded).toBe(25);
    expect(awards.find((a) => a.organizationId === "uni-mdis")?.pointsAwarded).toBe(25);

    // Mutating returned policySnapshot must NOT mutate global tier preset
    awards[0]!.policySnapshot.champion = 9999;
    expect(getTierRankingPolicy("NATIONAL").champion).toBe(250);
  });

  it("computes LOCAL and CITY placement points and rejects placement < 1", () => {
    const localPolicy = getTierRankingPolicy("LOCAL");
    expect(pointsForPlacement(1, localPolicy)).toBe(100);
    expect(pointsForPlacement(2, localPolicy)).toBe(60);
    expect(pointsForPlacement(3, localPolicy)).toBe(40);
    expect(pointsForPlacement(4, localPolicy)).toBe(20);
    expect(pointsForPlacement(8, localPolicy)).toBe(10);

    const cityPolicy = getTierRankingPolicy("CITY");
    expect(pointsForPlacement(1, cityPolicy)).toBe(175);
    expect(pointsForPlacement(2, cityPolicy)).toBe(110);
    expect(pointsForPlacement(3, cityPolicy)).toBe(75);
    expect(pointsForPlacement(4, cityPolicy)).toBe(35);
    expect(pointsForPlacement(5, cityPolicy)).toBe(15);

    expect(() => pointsForPlacement(0, localPolicy)).toThrow(/placement/i);
  });
});
