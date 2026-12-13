import { describe, expect, it } from "vitest";
import {
  computeCategoryHalfScore,
  computeOrganizationOverall,
  getDisciplineActivityThreshold,
  getMarraRankTier,
  isDisciplineActiveForOverall,
  rankOrganizationsOverall,
  type OverallSeasonContext,
} from "@/lib/domain/overall-ranking-engine";

describe("MARRA Overall Ranking Engine (Sports + Academics)", () => {
  it("counts a discipline from its first rated result (launch period: no activity minimums)", () => {
    expect(getDisciplineActivityThreshold("SPORTS")).toBe(1);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "football",
        category: "SPORTS",
        ratingM: 1300,
        ratedEventsCount: 0,
      })
    ).toBe(false);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "football",
        category: "SPORTS",
        ratingM: 1300,
        ratedEventsCount: 1,
      })
    ).toBe(true);

    // ACADEMICS: one completed olympiad is enough, however many the season has
    expect(getDisciplineActivityThreshold("ACADEMICS", 0)).toBe(1);
    expect(getDisciplineActivityThreshold("ACADEMICS", 5)).toBe(1);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "math",
        category: "ACADEMICS",
        ratingM: 1400,
        ratedEventsCount: 0,
        totalAvailableOlympiadsInDiscipline: 3,
      })
    ).toBe(false);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "math",
        category: "ACADEMICS",
        ratingM: 1400,
        ratedEventsCount: 1,
        totalAvailableOlympiadsInDiscipline: 3,
      })
    ).toBe(true);
  });

  it("scales diversityScore onto the M-scale via Math.max(2000, maxCategoryRatingInSeason)", () => {
    // 2 active out of 4 sports, avg 2200, max 2500:
    // diversity = 0.5 * 2500 = 1250; category = 0.6 * 2200 + 0.4 * 1250 = 1820
    const halfAboveBase = computeCategoryHalfScore({
      category: "SPORTS",
      disciplines: [
        { disciplineId: "football", category: "SPORTS", ratingM: 2300, ratedEventsCount: 6 },
        { disciplineId: "volleyball", category: "SPORTS", ratingM: 2100, ratedEventsCount: 5 },
        // Inactive (no rated events yet) — excluded from both quality and diversity
        { disciplineId: "chess", category: "SPORTS", ratingM: 2800, ratedEventsCount: 0 },
      ],
      totalDisciplinesInCategory: 4,
      maxCategoryRatingInSeason: 2500,
    });
    expect(halfAboveBase.activeDisciplinesCount).toBe(2);
    expect(halfAboveBase.qualityScore).toBe(2200);
    expect(halfAboveBase.diversityScaleM).toBe(2500);
    expect(halfAboveBase.diversityScore).toBe(1250);
    expect(halfAboveBase.categoryScore).toBe(1820);

    // max below the 2000 start -> the scale floors at 2000
    const halfBelowBase = computeCategoryHalfScore({
      category: "ACADEMICS",
      disciplines: [
        {
          disciplineId: "math",
          category: "ACADEMICS",
          ratingM: 1900,
          ratedEventsCount: 1,
          totalAvailableOlympiadsInDiscipline: 2,
        },
      ],
      totalDisciplinesInCategory: 2,
      maxCategoryRatingInSeason: 1920,
    });
    expect(halfBelowBase.diversityScaleM).toBe(2000);
    expect(halfBelowBase.diversityScore).toBe(1000);
    expect(halfBelowBase.categoryScore).toBe(0.6 * 1900 + 0.4 * 1000);
  });

  it("contributes 0 for an empty academic half (or empty sports half) in Overall score", () => {
    const ctx: OverallSeasonContext = {
      totalSportsDisciplinesInSeason: 3,
      totalAcademicsDisciplinesInSeason: 2,
      maxSportsRatingInSeason: 4000,
      maxAcademicsRatingInSeason: 4000,
    };

    // Sports-only university (0 active academic disciplines)
    // Sports: 3/3 active, avg = 4000 -> quality = 4000, diversity = (3/3)*4000 = 4000 -> sportsScore = 4000
    // Academics: 0 active -> academicsScore = 0
    // Overall = 0.5 * 4000 + 0.5 * 0 = 2000 (Bronze)
    const sportsOnly = computeOrganizationOverall(
      {
        organizationId: "uni-sports-only",
        organizationName: "Sports Only University",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 4000, ratedEventsCount: 6 },
          { disciplineId: "volleyball", category: "SPORTS", ratingM: 4000, ratedEventsCount: 5 },
          { disciplineId: "chess", category: "SPORTS", ratingM: 4000, ratedEventsCount: 5 },
          // Below academic threshold (0 events)
          {
            disciplineId: "math",
            category: "ACADEMICS",
            ratingM: 1000,
            ratedEventsCount: 0,
            totalAvailableOlympiadsInDiscipline: 2,
          },
        ],
      },
      ctx
    );

    expect(sportsOnly.sports.categoryScore).toBe(4000);
    expect(sportsOnly.academics.activeDisciplinesCount).toBe(0);
    expect(sportsOnly.academics.categoryScore).toBe(0);
    expect(sportsOnly.overallScore).toBe(2000);
    expect(sportsOnly.rankTier).toBe("Bronze");

    // Balanced strong university beats sports-only specialist decisively
    const balanced = computeOrganizationOverall(
      {
        organizationId: "uni-balanced",
        organizationName: "Balanced University",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 3500, ratedEventsCount: 5 },
          { disciplineId: "volleyball", category: "SPORTS", ratingM: 3500, ratedEventsCount: 5 },
          { disciplineId: "chess", category: "SPORTS", ratingM: 3500, ratedEventsCount: 5 },
          {
            disciplineId: "math",
            category: "ACADEMICS",
            ratingM: 3800,
            ratedEventsCount: 2,
            totalAvailableOlympiadsInDiscipline: 2,
          },
          {
            disciplineId: "it",
            category: "ACADEMICS",
            ratingM: 3800,
            ratedEventsCount: 2,
            totalAvailableOlympiadsInDiscipline: 2,
          },
        ],
      },
      ctx
    );

    // Sports: 0.6*3500 + 0.4*4000 = 3700; Academics: 0.6*3800 + 0.4*4000 = 3880; Overall = 3790 (Gold)
    expect(balanced.sports.categoryScore).toBe(3700);
    expect(balanced.academics.categoryScore).toBe(3880);
    expect(balanced.overallScore).toBe(3790);
    expect(balanced.rankTier).toBe("Gold");

    const leaderboard = rankOrganizationsOverall(
      [
        {
          organizationId: "uni-sports-only",
          organizationName: "Sports Only University",
          disciplines: [
            { disciplineId: "football", category: "SPORTS", ratingM: 4000, ratedEventsCount: 6 },
          ],
        },
        {
          organizationId: "uni-balanced",
          organizationName: "Balanced University",
          disciplines: [
            { disciplineId: "football", category: "SPORTS", ratingM: 3500, ratedEventsCount: 5 },
            {
              disciplineId: "math",
              category: "ACADEMICS",
              ratingM: 3800,
              ratedEventsCount: 1,
              totalAvailableOlympiadsInDiscipline: 2,
            },
          ],
        },
      ],
      ctx
    );
    expect(leaderboard[0]?.organizationId).toBe("uni-balanced");
    expect(leaderboard[0]?.rank).toBe(1);
    expect(leaderboard[1]?.organizationId).toBe("uni-sports-only");
    expect(leaderboard[1]?.rank).toBe(2);
  });

  it("ranks corporate organizations on SPORTS only (no academics half)", () => {
    const context = {
      totalSportsDisciplinesInSeason: 1,
      totalAcademicsDisciplinesInSeason: 2,
      maxSportsRatingInSeason: 1200,
      maxAcademicsRatingInSeason: 1000,
    };
    const disciplines = [
      { disciplineId: "football", category: "SPORTS" as const, ratingM: 1200, ratedEventsCount: 3 },
    ];
    const university = computeOrganizationOverall(
      { organizationId: "u", organizationName: "Uni", disciplines },
      context
    );
    const bank = computeOrganizationOverall(
      { organizationId: "b", organizationName: "Bank", disciplines, sportsOnly: true },
      context
    );
    expect(bank.rawOverallScore).toBeCloseTo(university.sports.categoryScore);
    expect(university.rawOverallScore).toBeCloseTo(university.sports.categoryScore / 2);
  });

  it("maps M-point boundaries cleanly across all 6 MARRA rank tiers", () => {
    expect(getMarraRankTier(0)).toBe("Bronze");
    expect(getMarraRankTier(2000)).toBe("Bronze");
    expect(getMarraRankTier(2499)).toBe("Bronze");
    expect(getMarraRankTier(2500)).toBe("Silver");
    expect(getMarraRankTier(3499)).toBe("Silver");
    expect(getMarraRankTier(3500)).toBe("Gold");
    expect(getMarraRankTier(4999)).toBe("Gold");
    expect(getMarraRankTier(5000)).toBe("Platinum");
    expect(getMarraRankTier(6999)).toBe("Platinum");
    expect(getMarraRankTier(7000)).toBe("Diamond");
    expect(getMarraRankTier(8999)).toBe("Diamond");
    expect(getMarraRankTier(9000)).toBe("Legend");
  });
});
