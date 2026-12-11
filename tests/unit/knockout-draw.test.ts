import { describe, expect, it } from "vitest";
import { buildKnockoutDraw, MIN_TEAMS_TO_START } from "@/lib/domain/knockout-draw";

const teams = (n: number) => Array.from({ length: n }, (_, i) => `t${i + 1}`);
// Deterministic "shuffle" for tests: keeps the order.
const keep = <T,>(xs: readonly T[]) => [...xs];

function countBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return Object.fromEntries(m);
}

describe("knockout draw", () => {
  it("8 teams: quarterfinals, semifinals, final and third place, sides A and B", () => {
    const d = buildKnockoutDraw(teams(8), keep);
    expect(countBy(d.matches, (m) => m.stage)).toEqual({
      QUARTERFINAL: 4,
      SEMIFINAL: 2,
      FINAL: 1,
      THIRD_PLACE: 1,
    });
    const qf = d.matches.filter((m) => m.stage === "QUARTERFINAL");
    expect(qf.map((m) => m.side)).toEqual(["A", "A", "B", "B"]);
    // Every team plays exactly one quarterfinal.
    expect(qf.flatMap((m) => [m.homeTeamId, m.awayTeamId]).sort()).toEqual(teams(8).sort());
    // Winners of QF1 and QF2 meet in SF1 (home/away).
    const sf1 = d.matches.find((m) => m.stage === "SEMIFINAL" && m.side === "A")!;
    expect(qf[0]!.next).toEqual({ key: sf1.key, slot: "HOME" });
    expect(qf[1]!.next).toEqual({ key: sf1.key, slot: "AWAY" });
    // Semifinal losers go to the third-place match, winners to the final.
    const final = d.matches.find((m) => m.stage === "FINAL")!;
    const third = d.matches.find((m) => m.stage === "THIRD_PLACE")!;
    expect(sf1.next).toEqual({ key: final.key, slot: "HOME" });
    expect(sf1.loserNext).toEqual({ key: third.key, slot: "HOME" });
    expect(d.playInCount).toBe(0);
  });

  it("12 teams: 4 play-in matches even the field to 8, 4 teams wait", () => {
    const d = buildKnockoutDraw(teams(12), keep);
    const playIn = d.matches.filter((m) => m.stage === "PLAY_IN");
    expect(playIn).toHaveLength(4);
    expect(d.playInCount).toBe(4);
    const qf = d.matches.filter((m) => m.stage === "QUARTERFINAL");
    expect(qf).toHaveLength(4);
    // 4 teams are placed straight into the quarterfinals, 4 slots wait for play-in winners.
    const placed = qf.flatMap((m) => [m.homeTeamId, m.awayTeamId]).filter(Boolean);
    expect(placed).toHaveLength(4);
    for (const p of playIn) {
      expect(p.homeTeamId && p.awayTeamId).toBeTruthy();
      const target = qf.find((m) => m.key === p.next!.key)!;
      const slotTeam = p.next!.slot === "HOME" ? target.homeTeamId : target.awayTeamId;
      expect(slotTeam).toBeNull();
    }
    // Nobody plays twice in the first round, every team appears once.
    const firstRound = [...playIn.flatMap((m) => [m.homeTeamId, m.awayTeamId]), ...placed];
    expect(new Set(firstRound).size).toBe(12);
  });

  it("35 teams: 3 play-in matches to reach 32, then round of 32 down to the final", () => {
    const d = buildKnockoutDraw(teams(35), keep);
    expect(countBy(d.matches, (m) => m.stage)).toEqual({
      PLAY_IN: 3,
      ROUND_OF_32: 16,
      ROUND_OF_16: 8,
      QUARTERFINAL: 4,
      SEMIFINAL: 2,
      FINAL: 1,
      THIRD_PLACE: 1,
    });
  });

  it("refuses fewer teams than the minimum and duplicates", () => {
    expect(MIN_TEAMS_TO_START).toBe(8);
    expect(() => buildKnockoutDraw(teams(7), keep)).toThrow();
    expect(() => buildKnockoutDraw(["a", "a", ...teams(7)], keep)).toThrow();
    expect(() => buildKnockoutDraw(teams(65), keep)).toThrow();
  });

  it("draws with the shuffle it is given (secure random by default)", () => {
    let calls = 0;
    const spy = <T,>(xs: readonly T[]) => {
      calls += 1;
      return [...xs].reverse();
    };
    buildKnockoutDraw(teams(12), spy);
    expect(calls).toBe(2); // once for the play-in order, once for the first-round order
    const a = buildKnockoutDraw(teams(16)).matches.find((m) => m.stage === "ROUND_OF_16")!;
    expect(a.homeTeamId && a.awayTeamId).toBeTruthy();
  });
});
