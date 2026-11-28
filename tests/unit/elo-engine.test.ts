import { describe, expect, it } from "vitest";
import {
  K_CHAMPIONSHIP,
  K_FRIENDLY,
  LOSS_DAMPING,
  MIN_RATING,
  START_RATING,
  calculateEloMatch,
  canMatchBeRated,
  expectedScore,
} from "@/lib/domain/elo-engine";

describe("MARRA Elo Engine", () => {
  it("exposes exact MARRA specification constants", () => {
    expect(START_RATING).toBe(1000);
    expect(MIN_RATING).toBe(500);
    expect(K_FRIENDLY).toBe(32);
    expect(K_CHAMPIONSHIP).toBe(48);
    expect(LOSS_DAMPING).toBe(0.5);
  });

  it("computes symmetric expected score and soft loss damping (0.5x) for FRIENDLY and CHAMPIONSHIP", () => {
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 10);

    // Equal ratings in FRIENDLY (K=32): winner +16, loser -8 (damped from -16)
    const friendly = calculateEloMatch({
      homeRating: 1000,
      awayRating: 1000,
      outcome: "HOME_WIN",
      matchType: "FRIENDLY",
      isRated: true,
    });
    expect(friendly.applied).toBe(true);
    expect(friendly.kFactor).toBe(32);
    expect(friendly.homeDelta).toBe(16);
    expect(friendly.awayDelta).toBe(-8);
    expect(friendly.homeAfter).toBe(1016);
    expect(friendly.awayAfter).toBe(992);

    // Equal ratings in CHAMPIONSHIP (K=48): winner +24, loser -12 (damped from -24)
    const champ = calculateEloMatch({
      homeRating: 1000,
      awayRating: 1000,
      outcome: "AWAY_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: true,
    });
    expect(champ.applied).toBe(true);
    expect(champ.kFactor).toBe(48);
    expect(champ.homeDelta).toBe(-12);
    expect(champ.awayDelta).toBe(24);
    expect(champ.homeAfter).toBe(988);
    expect(champ.awayAfter).toBe(1024);
  });

  it("handles draws accurately (0 for equal ratings; damped loss for favorite, gain for underdog)", () => {
    const evenDraw = calculateEloMatch({
      homeRating: 1100,
      awayRating: 1100,
      outcome: "DRAW",
      matchType: "CHAMPIONSHIP",
      isRated: true,
    });
    expect(evenDraw.homeDelta).toBe(0);
    expect(evenDraw.awayDelta).toBe(0);
    expect(Object.is(evenDraw.homeDelta, -0)).toBe(false);
    expect(Object.is(evenDraw.awayDelta, -0)).toBe(false);

    // Favorite (1400) draws Underdog (1000) in CHAMPIONSHIP (K=48)
    // E_home = 1 / (1 + 10^(-400/400)) = 1 / 1.1 = 0.90909...
    // homeRaw = 48 * (0.5 - 0.90909) = -19.636 -> damped = round(-9.818) = -10
    // awayRaw = 48 * (0.5 - 0.09091) = +19.636 -> round = +20
    const upsetDraw = calculateEloMatch({
      homeRating: 1400,
      awayRating: 1000,
      outcome: "DRAW",
      matchType: "CHAMPIONSHIP",
      isRated: true,
    });
    expect(upsetDraw.homeDelta).toBe(-10);
    expect(upsetDraw.awayDelta).toBe(20);
    expect(upsetDraw.homeAfter).toBe(1390);
    expect(upsetDraw.awayAfter).toBe(1020);
  });

  it("always returns delta = 0 for QUALIFICATION matches and unrated matches", () => {
    const qual = calculateEloMatch({
      homeRating: 1200,
      awayRating: 1000,
      outcome: "AWAY_WIN",
      matchType: "QUALIFICATION",
      isRated: true, // even if caller erroneously passes true, QUALIFICATION is strictly 0
    });
    expect(qual.applied).toBe(false);
    expect(qual.homeDelta).toBe(0);
    expect(qual.awayDelta).toBe(0);
    expect(qual.homeAfter).toBe(1200);
    expect(qual.awayAfter).toBe(1000);

    const unratedChamp = calculateEloMatch({
      homeRating: 1200,
      awayRating: 1000,
      outcome: "HOME_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: false,
    });
    expect(unratedChamp.applied).toBe(false);
    expect(unratedChamp.homeDelta).toBe(0);
    expect(unratedChamp.awayDelta).toBe(0);
    expect(unratedChamp.homeAfter).toBe(1200);
    expect(unratedChamp.awayAfter).toBe(1000);
  });

  it("enforces the 500 M rating floor and maintains before + delta === after", () => {
    // Already at floor 500 -> loss cannot drop below 500
    const atFloor = calculateEloMatch({
      homeRating: 500,
      awayRating: 500,
      outcome: "AWAY_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: true,
    });
    expect(atFloor.homeRawRoundedDelta).toBe(-12);
    expect(atFloor.homeAfter).toBe(500);
    expect(atFloor.homeDelta).toBe(0);
    expect(atFloor.homeBefore + atFloor.homeDelta).toBe(atFloor.homeAfter);
    expect(atFloor.awayAfter).toBe(524);

    // Near floor 505 -> -12 loss clamps cleanly to 500 (effective delta -5)
    const nearFloor = calculateEloMatch({
      homeRating: 505,
      awayRating: 505,
      outcome: "AWAY_WIN",
      matchType: "CHAMPIONSHIP",
      isRated: true,
    });
    expect(nearFloor.homeRawRoundedDelta).toBe(-12);
    expect(nearFloor.homeAfter).toBe(500);
    expect(nearFloor.homeDelta).toBe(-5);
    expect(nearFloor.homeBefore + nearFloor.homeDelta).toBe(nearFloor.homeAfter);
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
