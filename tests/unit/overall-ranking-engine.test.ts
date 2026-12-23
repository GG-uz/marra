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

const ctx: OverallSeasonContext = {
  totalSportsDisciplinesInSeason: 3,
  totalAcademicsDisciplinesInSeason: 2,
};

describe("MARRA overall score — 50% of the sum of all counted disciplines", () => {
  it("counts a sport from its first rated match and an olympiad discipline after 1 olympiad", () => {
    expect(getDisciplineActivityThreshold("SPORTS")).toBe(1);
    const football = (ratedEventsCount: number) =>
      isDisciplineActiveForOverall({
        disciplineId: "football",
        category: "SPORTS",
        ratingM: 1300,
        ratedEventsCount,
      });
    expect(football(0)).toBe(false);
    expect(football(1)).toBe(true);

    expect(getDisciplineActivityThreshold("ACADEMICS", 5)).toBe(1);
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

  it("takes half of the sum, skipping sports without a rated match", () => {
    const half = computeCategoryHalfScore({
      category: "SPORTS",
      disciplines: [
        { disciplineId: "football", category: "SPORTS", ratingM: 2000, ratedEventsCount: 6 },
        { disciplineId: "volleyball", category: "SPORTS", ratingM: 1500, ratedEventsCount: 3 },
        { disciplineId: "chess", category: "SPORTS", ratingM: 2800, ratedEventsCount: 0 },
      ],
      totalDisciplinesInCategory: 3,
    });
    expect(half.activeDisciplinesCount).toBe(2);
    expect(half.sumRatingM).toBe(3500);
    expect(half.categoryScore).toBe(1750);
  });

  it("a second sport always adds points (owner's example)", () => {
    const oneSport = computeOrganizationOverall(
      {
        organizationId: "a",
        organizationName: "A",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 2000, ratedEventsCount: 5 },
        ],
        sportsOnly: true,
      },
      ctx
    );
    const twoSports = computeOrganizationOverall(
      {
        organizationId: "b",
        organizationName: "B",
        disciplines: [
          { disciplineId: "football", category: "SPORTS", ratingM: 2000, ratedEventsCount: 5 },
          { disciplineId: "volleyball", category: "SPORTS", ratingM: 1500, ratedEventsCount: 3 },
        ],
        sportsOnly: true,
      },
      ctx
    );
    expect(oneSport.overallScore).toBe(1000);
    expect(twoSports.overallScore).toBe(1750);

    const board = rankOrganizationsOverall(
      [
        { organizationId: "a", organizationName: "A", disciplines: [{ disciplineId: "football", category: "SPORTS", ratingM: 2000, ratedEventsCount: 5 }] },
        {
          organizationId: "b",
          organizationName: "B",
          disciplines: [
            { disciplineId: "football", category: "SPORTS", ratingM: 2000, ratedEventsCount: 5 },
            { disciplineId: "volleyball", category: "SPORTS", ratingM: 1500, ratedEventsCount: 3 },
          ],
        },
      ],
      ctx
    );
    expect(board.map((r) => r.organizationId)).toEqual(["b", "a"]);
    expect(board[0]?.rank).toBe(1);
  });

  it("adds olympiads to the sum for schools only", () => {
    const disciplines = [
      { disciplineId: "football", category: "SPORTS" as const, ratingM: 1200, ratedEventsCount: 3 },
      {
        disciplineId: "math",
        category: "ACADEMICS" as const,
        ratingM: 1400,
        ratedEventsCount: 1,
        totalAvailableOlympiadsInDiscipline: 1,
      },
    ];
    const school = computeOrganizationOverall(
      { organizationId: "s", organizationName: "School", disciplines },
      ctx
    );
    const university = computeOrganizationOverall(
      { organizationId: "u", organizationName: "Uni", disciplines, sportsOnly: true },
      ctx
    );
    expect(school.overallScore).toBe(1300);
    expect(university.overallScore).toBe(600);
    expect(university.academics.categoryScore).toBe(0);
  });

  it("maps M-point boundaries cleanly across all 6 MARRA rank tiers", () => {
    expect(getMarraRankTier(0)).toBe("Bronze");
    expect(getMarraRankTier(1249)).toBe("Bronze");
    expect(getMarraRankTier(1250)).toBe("Silver");
    expect(getMarraRankTier(1999)).toBe("Silver");
    expect(getMarraRankTier(2000)).toBe("Gold");
    expect(getMarraRankTier(2999)).toBe("Gold");
    expect(getMarraRankTier(3000)).toBe("Platinum");
    expect(getMarraRankTier(4499)).toBe("Platinum");
    expect(getMarraRankTier(4500)).toBe("Diamond");
    expect(getMarraRankTier(5999)).toBe("Diamond");
    expect(getMarraRankTier(6000)).toBe("Legend");
  });
});
