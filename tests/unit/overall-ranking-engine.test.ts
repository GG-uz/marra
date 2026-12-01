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
  it("enforces exact discipline activity thresholds for SPORTS (>=3) and ACADEMICS (ceil(50%), min 1)", () => {
    expect(getDisciplineActivityThreshold("SPORTS")).toBe(3);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "football",
        category: "SPORTS",
        ratingM: 1300,
        ratedEventsCount: 2,
      })
    ).toBe(false);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "football",
        category: "SPORTS",
        ratingM: 1300,
        ratedEventsCount: 3,
      })
    ).toBe(true);

    // ACADEMICS: minimum 1 even if 0 olympiads exist in season
    expect(getDisciplineActivityThreshold("ACADEMICS", 0)).toBe(1);
    expect(getDisciplineActivityThreshold("ACADEMICS", 1)).toBe(1);
    expect(getDisciplineActivityThreshold("ACADEMICS", 2)).toBe(1);
    expect(getDisciplineActivityThreshold("ACADEMICS", 3)).toBe(2);
    expect(getDisciplineActivityThreshold("ACADEMICS", 4)).toBe(2);
    expect(getDisciplineActivityThreshold("ACADEMICS", 5)).toBe(3);

    expect(
      isDisciplineActiveForOverall({
        disciplineId: "math",
        category: "ACADEMICS",
        ratingM: 1400,
        ratedEventsCount: 1,
        totalAvailableOlympiadsInDiscipline: 3,
      })
    ).toBe(false);
    expect(
      isDisciplineActiveForOverall({
        disciplineId: "math",
        category: "ACADEMICS",
        ratingM: 1400,
        ratedEventsCount: 2,
        totalAvailableOlympiadsInDiscipline: 3,
      })
    ).toBe(true);
  });

  it("scales diversityScore explicitly onto the M-scale via Math.max(1000, maxCategoryRatingInSeason)", () => {
    // Case 1: maxCategoryRatingInSeason > 1000 (e.g., 1500)
    // 2 active out of 4 sports disciplines, avg rating = 1200
    // qualityScore = 1200
    // diversityScore = (2/4) * Math.max(1000, 1500) = 0.5 * 1500 = 750
    // categoryScore = 0.6 * 1200 + 0.4 * 750 = 720 + 300 = 1020
    const halfAboveBase = computeCategoryHalfScore({
      category: "SPORTS",
      disciplines: [
        { disciplineId: "football", category: "SPORTS", ratingM: 1300, ratedEventsCount: 6 },
        { disciplineId: "volleyball", category: "SPORTS", ratingM: 1100, ratedEventsCount: 5 },
        // Inactive (< 3 rated events) — excluded from both quality and diversity
        { disciplineId: "chess", category: "SPORTS", ratingM: 1800, ratedEventsCount: 2 },
      ],
      totalDisciplinesInCategory: 4,
      maxCategoryRatingInSeason: 1500,
    });
    expect(halfAboveBase.activeDisciplinesCount).toBe(2);
    expect(halfAboveBase.qualityScore).toBe(1200);
    expect(halfAboveBase.diversityScaleM).toBe(1500);
    expect(halfAboveBase.diversityScore).toBe(750);
    expect(halfAboveBase.categoryScore).toBe(1020);

    // Case 2: maxCategoryRatingInSeason < 1000 (e.g., 920) -> scale floors at 1000
    // 1 active out of 2 -> diversityScore = 0.5 * 1000 = 500
    const halfBelowBase = computeCategoryHalfScore({
      category: "ACADEMICS",
      disciplines: [
        {
          disciplineId: "math",
          category: "ACADEMICS",
          ratingM: 900,
          ratedEventsCount: 1,
          totalAvailableOlympiadsInDiscipline: 2,
        },
      ],
      totalDisciplinesInCategory: 2,
      maxCategoryRatingInSeason: 920,
    });
    expect(halfBelowBase.diversityScaleM).toBe(1000);
    expect(halfBelowBase.diversityScore).toBe(500);
    expect(halfBelowBase.categoryScore).toBe(0.6 * 900 + 0.4 * 500); // 740
  });

  it("contributes 0 for an empty academic half (or empty sports half) in Overall score", () => {
    const ctx: OverallSeasonContext = {
      totalSportsDisciplinesInSeason: 3,
      totalAcademicsDisciplinesInSeason: 2,
      maxSportsRatingInSeason: 1400,
      maxAcademicsRatingInSeason: 1400,
    };

    // Sports-only university (0 active academic disciplines)
    // Sports: 3/3 active, avg = 1400 -> quality = 1400, diversity = (3/3)*1400 = 1400 -> sportsScore = 1400
    // Academics: 0 active -> academicsScore = 0
    // Overall = 0.5 * 1400 + 0.5 * 0 = 700 (Bronze)
    const sportsOnly = computeOrganizationOverall(
      {
        organizationId: "uni-sports-only",
        organizationName: "Sports Only University",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 1400, ratedEventsCount: 6 },
          { disciplineId: "volleyball", category: "SPORTS", ratingM: 1400, ratedEventsCount: 5 },
          { disciplineId: "chess", category: "SPORTS", ratingM: 1400, ratedEventsCount: 5 },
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

    expect(sportsOnly.sports.categoryScore).toBe(1400);
    expect(sportsOnly.academics.activeDisciplinesCount).toBe(0);
    expect(sportsOnly.academics.categoryScore).toBe(0);
    expect(sportsOnly.overallScore).toBe(700);
    expect(sportsOnly.rankTier).toBe("Bronze");

    // Balanced strong university beats sports-only specialist decisively
    const balanced = computeOrganizationOverall(
      {
        organizationId: "uni-balanced",
        organizationName: "Balanced University",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 1200, ratedEventsCount: 5 },
          { disciplineId: "volleyball", category: "SPORTS", ratingM: 1200, ratedEventsCount: 5 },
          { disciplineId: "chess", category: "SPORTS", ratingM: 1200, ratedEventsCount: 5 },
          {
            disciplineId: "math",
            category: "ACADEMICS",
            ratingM: 1300,
            ratedEventsCount: 2,
            totalAvailableOlympiadsInDiscipline: 2,
          },
          {
            disciplineId: "it",
            category: "ACADEMICS",
            ratingM: 1300,
            ratedEventsCount: 2,
            totalAvailableOlympiadsInDiscipline: 2,
          },
        ],
      },
      ctx
    );

    // Sports: 0.6*1200 + 0.4*1400 = 1280; Academics: 0.6*1300 + 0.4*1400 = 1340; Overall = 1310 (Gold)
    expect(balanced.sports.categoryScore).toBe(1280);
    expect(balanced.academics.categoryScore).toBe(1340);
    expect(balanced.overallScore).toBe(1310);
    expect(balanced.rankTier).toBe("Gold");

    const leaderboard = rankOrganizationsOverall(
      [
        {
          organizationId: "uni-sports-only",
          organizationName: "Sports Only University",
          disciplines: [
            { disciplineId: "football", category: "SPORTS", ratingM: 1400, ratedEventsCount: 6 },
          ],
        },
        {
          organizationId: "uni-balanced",
          organizationName: "Balanced University",
          disciplines: [
            { disciplineId: "football", category: "SPORTS", ratingM: 1200, ratedEventsCount: 5 },
            {
              disciplineId: "math",
              category: "ACADEMICS",
              ratingM: 1300,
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
    expect(getMarraRankTier(500)).toBe("Bronze");
    expect(getMarraRankTier(1049)).toBe("Bronze");
    expect(getMarraRankTier(1050)).toBe("Silver");
    expect(getMarraRankTier(1199)).toBe("Silver");
    expect(getMarraRankTier(1200)).toBe("Gold");
    expect(getMarraRankTier(1399)).toBe("Gold");
    expect(getMarraRankTier(1400)).toBe("Platinum");
    expect(getMarraRankTier(1599)).toBe("Platinum");
    expect(getMarraRankTier(1600)).toBe("Diamond");
    expect(getMarraRankTier(1799)).toBe("Diamond");
    expect(getMarraRankTier(1800)).toBe("Legend");
    expect(getMarraRankTier(2400)).toBe("Legend");
  });
});
