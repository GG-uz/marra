import {
  DEFAULT_PILOT_RANKING_POLICY,
  type RankingPolicy,
} from "@/types/domain";

export interface TournamentParticipantPlacement {
  bankId: string;
  teamId: string;
  placement: number; // 1 = champion, 2 = runner-up, 3 = 3rd, 4 = 4th, >=5 = participant
}

export interface ComputedRankingAward {
  bankId: string;
  teamId: string;
  placement: number;
  pointsAwarded: number;
  policySnapshot: RankingPolicy;
}

export interface RawRankingAwardRow {
  bankId: string;
  bankName: string;
  shortName: string;
  bankSlug: string;
  logoUrl: string | null;
  placement: number;
  pointsAwarded: number;
}

export interface AggregatedBankRanking {
  rank: number;
  bankId: string;
  bankName: string;
  shortName: string;
  bankSlug: string;
  logoUrl: string | null;
  totalPoints: number;
  tournamentsPlayed: number;
  championships: number;
  podiums: number;
}

export function normalizeRankingPolicy(
  input?: Partial<RankingPolicy> | null
): RankingPolicy {
  return {
    champion: input?.champion ?? DEFAULT_PILOT_RANKING_POLICY.champion,
    runnerUp: input?.runnerUp ?? DEFAULT_PILOT_RANKING_POLICY.runnerUp,
    thirdPlace: input?.thirdPlace ?? DEFAULT_PILOT_RANKING_POLICY.thirdPlace,
    fourthPlace: input?.fourthPlace ?? DEFAULT_PILOT_RANKING_POLICY.fourthPlace,
    participant: input?.participant ?? DEFAULT_PILOT_RANKING_POLICY.participant,
    maxCountedTeamsPerBank:
      input?.maxCountedTeamsPerBank ??
      DEFAULT_PILOT_RANKING_POLICY.maxCountedTeamsPerBank,
    isPilotPolicy:
      input?.isPilotPolicy ?? DEFAULT_PILOT_RANKING_POLICY.isPilotPolicy,
  };
}

export function pointsForPlacement(
  placement: number,
  policy: RankingPolicy
): number {
  if (placement < 1) {
    throw new Error("Placement must be >= 1");
  }
  switch (placement) {
    case 1:
      return policy.champion;
    case 2:
      return policy.runnerUp;
    case 3:
      return policy.thirdPlace;
    case 4:
      return policy.fourthPlace;
    default:
      return policy.participant;
  }
}

/**
 * Computes season bank ranking awards for a completed tournament.
 * Enforces:
 *   - Configurable pilot policy snapshot saved per award
 *   - At most `policy.maxCountedTeamsPerBank` (1 in pilot) counted team per bank per tournament
 *   - Best placement kept if multiple entries exist for the same bank
 *   - Zero duplicate bank awards within a tournament
 */
export function computeTournamentRankingAwards(
  placements: readonly TournamentParticipantPlacement[],
  rawPolicy?: Partial<RankingPolicy> | null
): ComputedRankingAward[] {
  const policy = normalizeRankingPolicy(rawPolicy);
  const sorted = placements.toSorted((a, b) => a.placement - b.placement);

  const bankCounts = new Map<string, number>();
  const awards: ComputedRankingAward[] = [];

  for (const item of sorted) {
    const count = bankCounts.get(item.bankId) ?? 0;
    if (count >= policy.maxCountedTeamsPerBank) {
      continue;
    }
    bankCounts.set(item.bankId, count + 1);
    awards.push({
      bankId: item.bankId,
      teamId: item.teamId,
      placement: item.placement,
      pointsAwarded: pointsForPlacement(item.placement, policy),
      policySnapshot: { ...policy },
    });
  }

  return awards;
}

/**
 * Aggregates bank ranking awards into an ordered leaderboard.
 * Tie-break order: Total Points (DESC) -> Championships (DESC) -> Podiums (DESC) -> Bank Name (ASC).
 */
export function aggregateBankRankings(
  awards: readonly RawRankingAwardRow[]
): AggregatedBankRanking[] {
  const byBank = new Map<
    string,
    {
      bankId: string;
      bankName: string;
      shortName: string;
      bankSlug: string;
      logoUrl: string | null;
      totalPoints: number;
      tournamentsPlayed: number;
      championships: number;
      podiums: number;
    }
  >();

  for (const award of awards) {
    const existing = byBank.get(award.bankId);
    if (existing) {
      existing.totalPoints += award.pointsAwarded;
      existing.tournamentsPlayed += 1;
      if (award.placement === 1) existing.championships += 1;
      if (award.placement <= 3) existing.podiums += 1;
    } else {
      byBank.set(award.bankId, {
        bankId: award.bankId,
        bankName: award.bankName,
        shortName: award.shortName,
        bankSlug: award.bankSlug,
        logoUrl: award.logoUrl,
        totalPoints: award.pointsAwarded,
        tournamentsPlayed: 1,
        championships: award.placement === 1 ? 1 : 0,
        podiums: award.placement <= 3 ? 1 : 0,
      });
    }
  }

  const ordered = Array.from(byBank.values()).toSorted((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.championships !== a.championships) {
      return b.championships - a.championships;
    }
    if (b.podiums !== a.podiums) return b.podiums - a.podiums;
    return a.bankName.localeCompare(b.bankName);
  });

  return ordered.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}
