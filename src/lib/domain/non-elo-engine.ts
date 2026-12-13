import {
  DEFAULT_PILOT_RANKING_POLICY,
  type RankingPolicy,
  type TournamentTier,
} from "@/types/domain";

/**
 * Standard MARRA Non-Elo tournament M-point presets by competition tier.
 * Used for Academic Olympiads and Non-Elo multi-participant competitions.
 */
export const NON_ELO_TIER_PRESETS: Readonly<Record<TournamentTier, RankingPolicy>> = {
  LOCAL: {
    champion: 100,
    runnerUp: 60,
    thirdPlace: 40,
    fourthPlace: 20,
    participant: 10,
    maxCountedTeamsPerBank: 1,
    tier: "LOCAL",
    isPilotPolicy: false,
  },
  CITY: {
    champion: 175,
    runnerUp: 110,
    thirdPlace: 75,
    fourthPlace: 35,
    participant: 15,
    maxCountedTeamsPerBank: 1,
    tier: "CITY",
    isPilotPolicy: false,
  },
  NATIONAL: {
    champion: 250,
    runnerUp: 150,
    thirdPlace: 100,
    fourthPlace: 50,
    participant: 25,
    maxCountedTeamsPerBank: 1,
    tier: "NATIONAL",
    isPilotPolicy: false,
  },
};

/**
 * Bonus on top of the match points when a tournament played for match points
 * ends (PLAN.md 6.51, halved): champion +300, runner-up +200, third +125, everyone
 * else who took part +50.
 */
export const MATCH_TOURNAMENT_PLACEMENT_BONUS: Readonly<RankingPolicy> = {
  champion: 300,
  runnerUp: 200,
  thirdPlace: 125,
  fourthPlace: 50,
  participant: 50,
  maxCountedTeamsPerBank: 1,
  isPilotPolicy: false,
};

export function getTierRankingPolicy(tier: TournamentTier): RankingPolicy {
  return { ...NON_ELO_TIER_PRESETS[tier] };
}

export interface OrganizationPlacementInput {
  organizationId: string;
  teamId?: string | null;
  placement: number; // 1 = champion, 2 = runner-up, 3 = 3rd, 4 = 4th, >=5 = participant
}

export interface ComputedNonEloAward {
  organizationId: string;
  teamId: string | null;
  placement: number;
  pointsAwarded: number;
  policySnapshot: RankingPolicy;
}

export interface TournamentParticipantPlacement {
  bankId: string;
  teamId: string;
  placement: number; // 1 = champion, 2 = runner-up, 3 = 3rd, 4 = 4th, >=5 = participant
}

export interface ComputedRankingAward {
  bankId: string;
  organizationId: string;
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
  input?: Partial<RankingPolicy> | null,
  tier?: TournamentTier
): RankingPolicy {
  const effectiveTier = tier ?? input?.tier;
  const fallback = effectiveTier
    ? NON_ELO_TIER_PRESETS[effectiveTier]
    : DEFAULT_PILOT_RANKING_POLICY;

  return {
    champion: input?.champion ?? fallback.champion,
    runnerUp: input?.runnerUp ?? fallback.runnerUp,
    thirdPlace: input?.thirdPlace ?? fallback.thirdPlace,
    fourthPlace: input?.fourthPlace ?? fallback.fourthPlace,
    participant: input?.participant ?? fallback.participant,
    maxCountedTeamsPerBank:
      input?.maxCountedTeamsPerBank ?? fallback.maxCountedTeamsPerBank,
    ...(effectiveTier ? { tier: effectiveTier } : {}),
    isPilotPolicy: input?.isPilotPolicy ?? fallback.isPilotPolicy,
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
 * Computes Non-Elo M-point awards for a completed tournament or academic olympiad.
 * Enforces:
 *   - Immutable `policySnapshot` saved per award
 *   - At most `policy.maxCountedTeamsPerBank` (default 1) counted award per organization per tournament
 *   - Best placement kept if multiple entries exist for the same organization
 *   - Zero duplicate organization awards within a tournament
 */
export function computeNonEloTournamentAwards(
  placements: readonly OrganizationPlacementInput[],
  policyOrTier?: Partial<RankingPolicy> | TournamentTier | null
): ComputedNonEloAward[] {
  const policy =
    typeof policyOrTier === "string"
      ? getTierRankingPolicy(policyOrTier)
      : normalizeRankingPolicy(policyOrTier);

  const sorted = placements.toSorted((a, b) => a.placement - b.placement);
  const orgCounts = new Map<string, number>();
  const awards: ComputedNonEloAward[] = [];

  for (const item of sorted) {
    const count = orgCounts.get(item.organizationId) ?? 0;
    if (count >= policy.maxCountedTeamsPerBank) {
      continue;
    }
    orgCounts.set(item.organizationId, count + 1);
    awards.push({
      organizationId: item.organizationId,
      teamId: item.teamId ?? null,
      placement: item.placement,
      pointsAwarded: pointsForPlacement(item.placement, policy),
      policySnapshot: { ...policy },
    });
  }

  return awards;
}

/**
 * Backward-compatible wrapper preserving `bankId` / `teamId` output shape
 * for existing tournament completion flows and unit tests.
 */
export function computeTournamentRankingAwards(
  placements: readonly TournamentParticipantPlacement[],
  rawPolicy?: Partial<RankingPolicy> | TournamentTier | null
): ComputedRankingAward[] {
  const computed = computeNonEloTournamentAwards(
    placements.map((p) => ({
      organizationId: p.bankId,
      teamId: p.teamId,
      placement: p.placement,
    })),
    rawPolicy
  );

  return computed.map((award) => ({
    bankId: award.organizationId,
    organizationId: award.organizationId,
    teamId: award.teamId ?? "",
    placement: award.placement,
    pointsAwarded: award.pointsAwarded,
    policySnapshot: award.policySnapshot,
  }));
}

/**
 * Aggregates organization ranking awards into an ordered leaderboard.
 * Tie-break order: Total Points (DESC) -> Championships (DESC) -> Podiums (DESC) -> Name (ASC).
 */
export function aggregateBankRankings(
  awards: readonly RawRankingAwardRow[]
): AggregatedBankRanking[] {
  const byOrg = new Map<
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
    const existing = byOrg.get(award.bankId);
    if (existing) {
      existing.totalPoints += award.pointsAwarded;
      existing.tournamentsPlayed += 1;
      if (award.placement === 1) existing.championships += 1;
      if (award.placement <= 3) existing.podiums += 1;
    } else {
      byOrg.set(award.bankId, {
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

  const ordered = Array.from(byOrg.values()).toSorted((a, b) => {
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

export const aggregateOrganizationRankings = aggregateBankRankings;
