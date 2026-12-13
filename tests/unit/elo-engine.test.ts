import { describe, expect, it } from "vitest";
import {
  MIN_RATING,
  START_RATING,
  calculateEloMatch,
  canMatchBeRated,
  gainSlowdownFactor,
  matchPoints,
} from "@/lib/domain/elo-engine";

function play(home: number, away: number, outcome: "HOME_WIN" | "DRAW" | "AWAY_WIN") {
  return calculateEloMatch({
    homeRating: home,
    awayRating: away,
    outcome,
    matchType: "FRIENDLY",
    isRated: true,
  });
}

describe("MARRA match points", () => {
  it("starts at 1000 with a 500 floor", () => {
    expect(START_RATING).toBe(1000);
    expect(MIN_RATING).toBe(500);
  });

  it("gives +150 / +40 / -75 between equal teams", () => {
    const win = play(1000, 1000, "HOME_WIN");
    expect(win.homeDelta).toBe(150);
    expect(win.awayDelta).toBe(-75);
    const draw = play(1000, 1000, "DRAW");
    expect(draw.homeDelta).toBe(40);
    expect(draw.awayDelta).toBe(40);
  });

  it("pays more for beating a stronger side and costs more to lose to a weaker one", () => {
    expect(matchPoints(1000, 1500, "WIN")).toBeGreaterThan(150);
    expect(matchPoints(1500, 1000, "WIN")).toBeLessThan(150);
    expect(matchPoints(1500, 1000, "LOSS")).toBeLessThan(-75);
    expect(matchPoints(1000, 1500, "LOSS")).toBeGreaterThan(-75);
    // Bounded: a win is worth 63..188, a loss costs 31..94.
    expect(matchPoints(1000, 6000, "WIN")).toBe(188);
    expect(matchPoints(2900, 500, "WIN")).toBe(63);
    expect(matchPoints(6000, 1000, "LOSS")).toBe(-94);
    expect(matchPoints(500, 6000, "LOSS")).toBe(-31);
  });

  it("halves gains above 3000, cuts them tenfold above 6000, never softens losses", () => {
    expect(gainSlowdownFactor(3000)).toBe(1);
    expect(gainSlowdownFactor(3001)).toBe(0.5);
    expect(gainSlowdownFactor(6000)).toBe(0.5);
    expect(gainSlowdownFactor(6001)).toBe(0.1);
    expect(matchPoints(4000, 4000, "WIN")).toBe(75);
    expect(matchPoints(7000, 7000, "WIN")).toBe(15);
    expect(matchPoints(7000, 7000, "LOSS")).toBe(-75);
  });

  it("two wins and a loss against equal teams lands at 1200", () => {
    let team = START_RATING;
    team = play(team, 1000, "HOME_WIN").homeAfter;
    team = play(team, 1000, "HOME_WIN").homeAfter;
    team = play(team, 1000, "AWAY_WIN").homeAfter;
    expect(team).toBe(1200);
  });

  it("changes nothing for QUALIFICATION or unrated matches", () => {
    const qual = calculateEloMatch({
      homeRating: 1100,
      awayRating: 1000,
      outcome: "AWAY_WIN",
      matchType: "QUALIFICATION",
      isRated: true,
    });
    expect(qual.applied).toBe(false);
    expect(qual.homeDelta).toBe(0);
    const unrated = calculateEloMatch({
      homeRating: 1100,
      awayRating: 1000,
      outcome: "HOME_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: false,
    });
    expect(unrated.applied).toBe(false);
    expect(unrated.awayAfter).toBe(1000);
  });

  it("never drops below 500 and keeps before + delta === after", () => {
    const atFloor = play(530, 530, "AWAY_WIN");
    expect(atFloor.homeAfter).toBe(500);
    expect(atFloor.homeDelta).toBe(-30);
    for (const [h, a] of [[1000, 1300], [3100, 2900], [6500, 600]] as const) {
      for (const o of ["HOME_WIN", "DRAW", "AWAY_WIN"] as const) {
        const r = play(h, a, o);
        expect(r.homeBefore + r.homeDelta).toBe(r.homeAfter);
        expect(r.awayBefore + r.awayDelta).toBe(r.awayAfter);
        expect(Object.is(r.homeDelta, -0)).toBe(false);
      }
    }
  });

  it("enforces anti-farm cooldown of at least 2 intervening rated opponents for BOTH sides", () => {
    // Self-match is always blocked
    expect(canMatchBeRated([], [], "org-a", "org-a")).toBe(false);
    expect(canMatchBeRated([], [], "", "org-b")).toBe(false);

    // First-ever meeting (neither has faced the other recently) -> allowed
    expect(canMatchBeRated([], [], "org-a", "org-b")).toBe(true);
    expect(canMatchBeRated(["org-c"], ["org-d"], "org-a", "org-b")).toBe(true);

    // Immediate rematch (0 intervening matches) -> blocked
    expect(canMatchBeRated(["org-b"], ["org-a"], "org-a", "org-b")).toBe(false);

    // Only 1 intervening match each -> blocked
    expect(
      canMatchBeRated(["org-c", "org-b"], ["org-d", "org-a"], "org-a", "org-b")
    ).toBe(false);

    // Asymmetric: A played 2 others, B played only 1 other -> blocked
    expect(
      canMatchBeRated(
        ["org-c", "org-d", "org-b"],
        ["org-e", "org-a"],
        "org-a",
        "org-b"
      )
    ).toBe(false);

    // Asymmetric: A played only 1 other, B played 3 others -> blocked
    expect(
      canMatchBeRated(
        ["org-c", "org-b"],
        ["org-d", "org-e", "org-f", "org-a"],
        "org-a",
        "org-b"
      )
    ).toBe(false);

    // Both played at least 2 rated matches against other opponents since last meeting -> allowed
    expect(
      canMatchBeRated(
        ["org-c", "org-d", "org-b"],
        ["org-e", "org-f", "org-a"],
        "org-a",
        "org-b"
      )
    ).toBe(true);

    // Older history containing org-b earlier still passes when 2+ others happened since the MOST RECENT meeting
    expect(
      canMatchBeRated(
        ["org-c", "org-d", "org-b", "org-b"],
        ["org-e", "org-c", "org-a"],
        "org-a",
        "org-b"
      )
    ).toBe(true);
  });
});
