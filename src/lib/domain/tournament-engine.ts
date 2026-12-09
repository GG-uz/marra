import type { MatchStage, MatchStatus, StandingRow } from "@/types/domain";

export interface GroupTeamInput {
  teamId: string;
  teamName: string;
  shortCode: string;
  bankId: string;
  bankName: string;
  bankSlug: string;
  manualTiebreakRank: number | null;
}

export interface GroupMatchInput {
  id: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  resultConfirmedAt: string | null;
}

export interface KnockoutMatchInput {
  id: string;
  stage: MatchStage;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number;
  awayScore: number;
  homePenalties: number | null;
  awayPenalties: number | null;
  nextMatchId: string | null;
  nextMatchSlot: "HOME" | "AWAY" | null;
  loserNextMatchId: string | null;
  loserNextMatchSlot: "HOME" | "AWAY" | null;
}

export interface KnockoutResolution {
  winnerTeamId: string;
  loserTeamId: string;
  decidedByPenalties: boolean;
  winnerAdvance: { matchId: string; slot: "HOME" | "AWAY"; teamId: string } | null;
  loserAdvance: { matchId: string; slot: "HOME" | "AWAY"; teamId: string } | null;
}

interface InternalStats {
  team: GroupTeamInput;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

/**
 * Football standings calculation (Win = 3, Draw = 1, Loss = 0).
 * Deterministic tie-breaker order:
 *   1. Points (DESC)
 *   2. Goal difference (DESC)
 *   3. Goals scored (DESC)
 *   4. Complete head-to-head points within the tied subset (when every pair has played)
 *   5. Explicit organizer manualTiebreakRank (ASC) when provided
 * If teams remain tied after rules 1-5, needsOrganizerTiebreak = true is flagged
 * instead of arbitrarily choosing a winner.
 */
export function computeGroupStandings(
  teams: readonly GroupTeamInput[],
  matches: readonly GroupMatchInput[]
): StandingRow[] {
  const statsMap = new Map<string, InternalStats>();

  for (const team of teams) {
    statsMap.set(team.teamId, {
      team,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
    });
  }

  const confirmedFinished = matches.filter(
    (m) =>
      m.status === "FINISHED" &&
      m.homeTeamId !== null &&
      m.awayTeamId !== null &&
      m.homeScore !== null &&
      m.awayScore !== null &&
      m.resultConfirmedAt !== null
  );

  for (const match of confirmedFinished) {
    const home = statsMap.get(match.homeTeamId!);
    const away = statsMap.get(match.awayTeamId!);
    if (!home || !away) continue;

    const hs = match.homeScore!;
    const as = match.awayScore!;

    home.played += 1;
    away.played += 1;
    home.goalsFor += hs;
    home.goalsAgainst += as;
    away.goalsFor += as;
    away.goalsAgainst += hs;

    if (hs > as) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (hs < as) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }

    home.goalDifference = home.goalsFor - home.goalsAgainst;
    away.goalDifference = away.goalsFor - away.goalsAgainst;
  }

  // Group teams by primary deterministic key (points, GD, GF)
  const sortedPrimary = Array.from(statsMap.values()).toSorted((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference) {
      return b.goalDifference - a.goalDifference;
    }
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.team.teamName.localeCompare(b.team.teamName);
  });

  // Partition into equal-(points, GD, GF) buckets to apply H2H and manual tie-break
  const buckets: InternalStats[][] = [];
  for (const row of sortedPrimary) {
    const prevBucket = buckets[buckets.length - 1];
    const prev = prevBucket?.[0];
    if (
      prev &&
      prev.points === row.points &&
      prev.goalDifference === row.goalDifference &&
      prev.goalsFor === row.goalsFor
    ) {
      prevBucket.push(row);
    } else {
      buckets.push([row]);
    }
  }

  const finalRows: StandingRow[] = [];
  let currentRank = 1;

  for (const bucket of buckets) {
    if (bucket.length === 1) {
      const only = bucket[0]!;
      finalRows.push(toStandingRow(only, currentRank, false));
      currentRank += 1;
      continue;
    }

    const teamIds = new Set(bucket.map((b) => b.team.teamId));
    const h2hPoints = computeCompleteHeadToHeadPoints(teamIds, confirmedFinished);

    const ordered = bucket.toSorted((a, b) => {
      if (h2hPoints) {
        const hpDiff = (h2hPoints.get(b.team.teamId) ?? 0) - (h2hPoints.get(a.team.teamId) ?? 0);
        if (hpDiff !== 0) return hpDiff;
      }
      const ma = a.team.manualTiebreakRank;
      const mb = b.team.manualTiebreakRank;
      if (ma !== null && mb !== null && ma !== mb) return ma - mb;
      if (ma !== null && mb === null) return -1;
      if (ma === null && mb !== null) return 1;
      return a.team.teamName.localeCompare(b.team.teamName);
    });

    // Detect if any adjacent teams inside the bucket remain unresolved
    for (let i = 0; i < ordered.length; i += 1) {
      const item = ordered[i]!;
      const prev = i > 0 ? ordered[i - 1]! : null;
      const next = i < ordered.length - 1 ? ordered[i + 1]! : null;

      const tiedWithPrev = prev !== null && isUnresolvedTie(prev, item, h2hPoints);
      const tiedWithNext = next !== null && isUnresolvedTie(item, next, h2hPoints);
      const needsTiebreak = tiedWithPrev || tiedWithNext;

      const displayRank = tiedWithPrev
        ? finalRows[finalRows.length - 1]!.rank
        : currentRank;

      finalRows.push(toStandingRow(item, displayRank, needsTiebreak));
      currentRank += 1;
    }
  }

  return finalRows;
}

function computeCompleteHeadToHeadPoints(
  teamIds: Set<string>,
  confirmedMatches: readonly GroupMatchInput[]
): Map<string, number> | null {
  const pairSet = new Set<string>();
  const h2hPoints = new Map<string, number>();
  for (const id of teamIds) h2hPoints.set(id, 0);

  for (const match of confirmedMatches) {
    const h = match.homeTeamId!;
    const a = match.awayTeamId!;
    if (!teamIds.has(h) || !teamIds.has(a)) continue;

    const pairKey = h < a ? `${h}|${a}` : `${a}|${h}`;
    pairSet.add(pairKey);

    const hs = match.homeScore!;
    const as = match.awayScore!;
    if (hs > as) {
      h2hPoints.set(h, (h2hPoints.get(h) ?? 0) + 3);
    } else if (hs < as) {
      h2hPoints.set(a, (h2hPoints.get(a) ?? 0) + 3);
    } else {
      h2hPoints.set(h, (h2hPoints.get(h) ?? 0) + 1);
      h2hPoints.set(a, (h2hPoints.get(a) ?? 0) + 1);
    }
  }

  const requiredPairs = (teamIds.size * (teamIds.size - 1)) / 2;
  if (pairSet.size < requiredPairs) {
    return null;
  }
  return h2hPoints;
}

function isUnresolvedTie(
  a: InternalStats,
  b: InternalStats,
  h2hPoints: Map<string, number> | null
): boolean {
  // Teams that have not played yet are level by default, not tied: nothing to resolve.
  if (a.played === 0 && b.played === 0) return false;
  if (a.points !== b.points) return false;
  if (a.goalDifference !== b.goalDifference) return false;
  if (a.goalsFor !== b.goalsFor) return false;
  if (h2hPoints) {
    if ((h2hPoints.get(a.team.teamId) ?? 0) !== (h2hPoints.get(b.team.teamId) ?? 0)) {
      return false;
    }
  }
  if (
    a.team.manualTiebreakRank !== null &&
    b.team.manualTiebreakRank !== null &&
    a.team.manualTiebreakRank !== b.team.manualTiebreakRank
  ) {
    return false;
  }
  return true;
}

function toStandingRow(
  item: InternalStats,
  rank: number,
  needsOrganizerTiebreak: boolean
): StandingRow {
  return {
    teamId: item.team.teamId,
    teamName: item.team.teamName,
    shortCode: item.team.shortCode,
    bankId: item.team.bankId,
    bankName: item.team.bankName,
    bankSlug: item.team.bankSlug,
    played: item.played,
    won: item.won,
    drawn: item.drawn,
    lost: item.lost,
    goalsFor: item.goalsFor,
    goalsAgainst: item.goalsAgainst,
    goalDifference: item.goalDifference,
    points: item.points,
    rank,
    manualTiebreakRank: item.team.manualTiebreakRank,
    needsOrganizerTiebreak,
  };
}

/**
 * Resolves a knockout match result (QF, SF, Third Place, Final).
 * Enforces penalty shootout tie-breaking when regulation score is drawn.
 */
export function resolveKnockoutMatch(match: KnockoutMatchInput): KnockoutResolution {
  if (match.stage === "GROUP") {
    throw new Error("resolveKnockoutMatch cannot be called for GROUP stage matches");
  }
  if (!match.homeTeamId || !match.awayTeamId) {
    throw new Error("Both home and away teams must be assigned before confirming knockout result");
  }
  if (match.homeScore < 0 || match.awayScore < 0) {
    throw new Error("Match scores cannot be negative");
  }

  let winnerTeamId: string;
  let loserTeamId: string;
  let decidedByPenalties = false;

  if (match.homeScore > match.awayScore) {
    winnerTeamId = match.homeTeamId;
    loserTeamId = match.awayTeamId;
  } else if (match.awayScore > match.homeScore) {
    winnerTeamId = match.awayTeamId;
    loserTeamId = match.homeTeamId;
  } else {
    if (
      match.homePenalties === null ||
      match.awayPenalties === null ||
      match.homePenalties < 0 ||
      match.awayPenalties < 0
    ) {
      throw new Error(
        "Knockout match ended in a draw; penalty shootout scores are required"
      );
    }
    if (match.homePenalties === match.awayPenalties) {
      throw new Error("Penalty shootout scores cannot be tied");
    }
    decidedByPenalties = true;
    if (match.homePenalties > match.awayPenalties) {
      winnerTeamId = match.homeTeamId;
      loserTeamId = match.awayTeamId;
    } else {
      winnerTeamId = match.awayTeamId;
      loserTeamId = match.homeTeamId;
    }
  }

  return {
    winnerTeamId,
    loserTeamId,
    decidedByPenalties,
    winnerAdvance:
      match.nextMatchId && match.nextMatchSlot
        ? {
            matchId: match.nextMatchId,
            slot: match.nextMatchSlot,
            teamId: winnerTeamId,
          }
        : null,
    loserAdvance:
      match.loserNextMatchId && match.loserNextMatchSlot
        ? {
            matchId: match.loserNextMatchId,
            slot: match.loserNextMatchSlot,
            teamId: loserTeamId,
          }
        : null,
  };
}

/**
 * Validates allowed match status transitions.
 */
export function isValidMatchStatusTransition(
  current: MatchStatus,
  next: MatchStatus
): boolean {
  if (current === next) return true;
  switch (current) {
    case "SCHEDULED":
      return ["LIVE", "FINISHED", "POSTPONED", "CANCELLED"].includes(next);
    case "POSTPONED":
      return ["SCHEDULED", "LIVE", "FINISHED", "CANCELLED"].includes(next);
    case "LIVE":
      return ["FINISHED", "POSTPONED", "CANCELLED"].includes(next);
    case "FINISHED":
      // Organizers may amend confirmed finished matches (audited) but cannot revert to LIVE silently
      return ["FINISHED"].includes(next);
    case "CANCELLED":
      return ["SCHEDULED"].includes(next);
  }
}
