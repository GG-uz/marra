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
  it("starts at 2000 with a 1000 floor", () => {
    expect(START_RATING).toBe(2000);
    expect(MIN_RATING).toBe(1000);
  });

  it("gives +300 / +80 / -150 between equal teams", () => {
    const win = play(2000, 2000, "HOME_WIN");
    expect(win.homeDelta).toBe(300);
    expect(win.awayDelta).toBe(-150);
    const draw = play(2000, 2000, "DRAW");
    expect(draw.homeDelta).toBe(80);
    expect(draw.awayDelta).toBe(80);
  });

  it("pays more for beating a stronger side and costs more to lose to a weaker one", () => {
    expect(matchPoints(2000, 3000, "WIN")).toBeGreaterThan(300);
    expect(matchPoints(3000, 2000, "WIN")).toBeLessThan(300);
    expect(matchPoints(3000, 2000, "LOSS")).toBeLessThan(-150);
    expect(matchPoints(2000, 3000, "LOSS")).toBeGreaterThan(-150);
    // Bounded: a win is worth 125..375, a loss costs 63..188.
    expect(matchPoints(2000, 9000, "WIN")).toBe(375);
    expect(matchPoints(3900, 1000, "WIN")).toBe(125);
    expect(matchPoints(9000, 2000, "LOSS")).toBe(-188);
    expect(matchPoints(1000, 9000, "LOSS")).toBe(-63);
  });

  it("slows gains above 4000, 7000 and 9000 but never softens losses", () => {
    expect(gainSlowdownFactor(4000)).toBe(1);
    expect(gainSlowdownFactor(4001)).toBe(0.6);
    expect(gainSlowdownFactor(7001)).toBeCloseTo(1 / 3, 10);
    expect(gainSlowdownFactor(9001)).toBe(0.1);
    expect(matchPoints(5000, 5000, "WIN")).toBe(180);
    expect(matchPoints(8000, 8000, "WIN")).toBe(100);
    expect(matchPoints(9500, 9500, "WIN")).toBe(30);
    expect(matchPoints(9500, 9500, "LOSS")).toBe(-150);
  });

  it("matches the owner's example: two wins and a loss lands near 2450", () => {
    let team = START_RATING;
    team = play(team, 2000, "HOME_WIN").homeAfter;
    team = play(team, 2000, "HOME_WIN").homeAfter;
    team = play(team, 2000, "AWAY_WIN").homeAfter;
    expect(team).toBeGreaterThanOrEqual(2350);
    expect(team).toBeLessThan(2500);
  });

  it("changes nothing for QUALIFICATION or unrated matches", () => {
    const qual = calculateEloMatch({
      homeRating: 2200,
      awayRating: 2000,
      outcome: "AWAY_WIN",
      matchType: "QUALIFICATION",
      isRated: true,
    });
    expect(qual.applied).toBe(false);
    expect(qual.homeDelta).toBe(0);
    const unrated = calculateEloMatch({
      homeRating: 2200,
      awayRating: 2000,
      outcome: "HOME_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: false,
    });
    expect(unrated.applied).toBe(false);
    expect(unrated.awayAfter).toBe(2000);
  });

  it("never drops below 1000 and keeps before + delta === after", () => {
    const atFloor = play(1050, 1050, "AWAY_WIN");
    expect(atFloor.homeAfter).toBe(1000);
    expect(atFloor.homeDelta).toBe(-50);
    for (const [h, a] of [[2000, 2600], [4100, 3900], [7500, 1200]] as const) {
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
