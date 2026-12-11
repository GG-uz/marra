import crypto from "node:crypto";
import type { MatchStage } from "@/types/domain";

import { MIN_TEAMS_TO_START } from "@/lib/domain/tournament-rules";

export { MIN_TEAMS_TO_START };
export const MAX_DRAW_TEAMS = 64;

export type BracketSlot = "HOME" | "AWAY";

export interface DrawnMatch {
  /** Local key, unique within the draw; the caller maps keys to database ids. */
  key: string;
  stage: MatchStage;
  /** Human round label, e.g. "Четвертьфинал 2" is built by the UI from stage + number. */
  matchNumber: number;
  /** Left (A) or right (B) half of the bracket; the final and 3rd-place match have none. */
  side: "A" | "B" | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  /** Where the winner goes. */
  next: { key: string; slot: BracketSlot } | null;
  /** Where the loser goes (semifinal losers → third-place match). */
  loserNext: { key: string; slot: BracketSlot } | null;
}

export interface KnockoutDraw {
  matches: DrawnMatch[];
  /** Number of play-in matches needed to even the field. */
  playInCount: number;
  /** Size of the first full round (8, 16, 32 or 64). */
  bracketSize: number;
}

/** Fisher–Yates with a cryptographic source: nobody can predict or steer the draw. */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const ROUND_STAGE: Record<number, MatchStage> = {
  64: "ROUND_OF_64",
  32: "ROUND_OF_32",
  16: "ROUND_OF_16",
  8: "QUARTERFINAL",
  4: "SEMIFINAL",
  2: "FINAL",
};

/**
 * Draws a single-elimination bracket by lot.
 *
 * - Teams are shuffled; if their number is not a power of two, the first
 *   2·(N − P) teams play (N − P) play-in matches, where P is the largest power
 *   of two ≤ N, so exactly P teams reach the first full round. The others wait.
 * - Byes and play-in winners are spread over the first round in shuffled order.
 * - The first half of every round is side A, the second half side B; the final
 *   is A against B. Semifinal losers play for 3rd place.
 */
export function buildKnockoutDraw(
  teamIds: readonly string[],
  shuffle: <T>(xs: readonly T[]) => T[] = secureShuffle
): KnockoutDraw {
  const n = teamIds.length;
  if (new Set(teamIds).size !== n) {
    throw new Error("A team appears twice in the draw");
  }
  if (n < MIN_TEAMS_TO_START) {
    throw new Error(`At least ${MIN_TEAMS_TO_START} teams are required for the draw`);
  }
  if (n > MAX_DRAW_TEAMS) {
    throw new Error(`At most ${MAX_DRAW_TEAMS} teams can be drawn`);
  }

  let bracketSize = 1;
  while (bracketSize * 2 <= n) bracketSize *= 2;
  const playInCount = n - bracketSize;

  const order = shuffle(teamIds);
  const playInTeams = order.slice(0, playInCount * 2);
  const byeTeams = order.slice(playInCount * 2);

  const matches: DrawnMatch[] = [];

  // Main rounds, built from the final backwards so every match knows its target.
  const rounds: DrawnMatch[][] = [];
  for (let size = bracketSize; size >= 2; size /= 2) {
    const stage = ROUND_STAGE[size]!;
    const count = size / 2;
    const round: DrawnMatch[] = [];
    for (let i = 0; i < count; i += 1) {
      round.push({
        key: `${stage}-${i + 1}`,
        stage,
        matchNumber: i + 1,
        side: count === 1 ? null : i < count / 2 ? "A" : "B",
        homeTeamId: null,
        awayTeamId: null,
        next: null,
        loserNext: null,
      });
    }
    rounds.push(round);
  }
  for (let r = 0; r < rounds.length - 1; r += 1) {
    rounds[r]!.forEach((m, i) => {
      m.next = { key: rounds[r + 1]![Math.floor(i / 2)]!.key, slot: i % 2 === 0 ? "HOME" : "AWAY" };
    });
  }

  // Third-place match from the semifinal losers.
  const semis = rounds.find((r) => r[0]?.stage === "SEMIFINAL");
  let thirdPlace: DrawnMatch | null = null;
  if (semis) {
    thirdPlace = {
      key: "THIRD_PLACE-1",
      stage: "THIRD_PLACE",
      matchNumber: 1,
      side: null,
      homeTeamId: null,
      awayTeamId: null,
      next: null,
      loserNext: null,
    };
    semis.forEach((m, i) => {
      m.loserNext = { key: thirdPlace!.key, slot: i === 0 ? "HOME" : "AWAY" };
    });
  }

  // Fill the first full round: byes go straight in, play-in winners arrive later.
  const firstRound = rounds[0]!;
  const entrants: ({ team: string } | { playIn: number })[] = shuffle([
    ...byeTeams.map((team) => ({ team })),
    ...Array.from({ length: playInCount }, (_, i) => ({ playIn: i })),
  ]);
  const playIns: DrawnMatch[] = [];
  entrants.forEach((entrant, index) => {
    const target = firstRound[Math.floor(index / 2)]!;
    const slot: BracketSlot = index % 2 === 0 ? "HOME" : "AWAY";
    if ("team" in entrant) {
      if (slot === "HOME") target.homeTeamId = entrant.team;
      else target.awayTeamId = entrant.team;
    } else {
      const i = entrant.playIn;
      playIns.push({
        key: `PLAY_IN-${i + 1}`,
        stage: "PLAY_IN",
        matchNumber: i + 1,
        side: target.side,
        homeTeamId: playInTeams[i * 2]!,
        awayTeamId: playInTeams[i * 2 + 1]!,
        next: { key: target.key, slot },
        loserNext: null,
      });
    }
  });

  playIns.sort((a, b) => a.matchNumber - b.matchNumber);
  matches.push(...playIns);
  for (const round of rounds) matches.push(...round);
  if (thirdPlace) matches.push(thirdPlace);

  return { matches, playInCount, bracketSize };
}
