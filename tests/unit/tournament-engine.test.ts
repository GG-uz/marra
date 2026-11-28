import { describe, expect, it } from "vitest";
import {
  computeGroupStandings,
  isValidMatchStatusTransition,
  resolveKnockoutMatch,
  type GroupMatchInput,
  type GroupTeamInput,
} from "@/lib/domain/tournament-engine";
import {
  aggregateBankRankings,
  computeTournamentRankingAwards,
} from "@/lib/domain/ranking-engine";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { validateSafeImageBytes } from "@/lib/security/upload";
import { checkRateLimit, resetRateLimiter } from "@/lib/security/rate-limit";

function makeTeam(
  id: string,
  name: string,
  manualTiebreakRank: number | null = null
): GroupTeamInput {
  return {
    teamId: id,
    teamName: name,
    shortCode: id.toUpperCase(),
    bankId: `bank-${id}`,
    bankName: `Bank ${name}`,
    bankSlug: `bank-${id}`,
    manualTiebreakRank,
  };
}

describe("Tournament Engine — Football Group Standings", () => {
  it("computes W=3, D=1, L=0, GD, GF and ignores unconfirmed or non-finished matches", () => {
    const teams = [makeTeam("a", "Alpha"), makeTeam("b", "Beta"), makeTeam("c", "Gamma")];
    const matches: GroupMatchInput[] = [
      {
        id: "m1",
        homeTeamId: "a",
        awayTeamId: "b",
        status: "FINISHED",
        homeScore: 2,
        awayScore: 0,
        resultConfirmedAt: "2026-05-01T12:00:00Z",
      },
      {
        id: "m2",
        homeTeamId: "b",
        awayTeamId: "c",
        status: "FINISHED",
        homeScore: 1,
        awayScore: 1,
        resultConfirmedAt: "2026-05-02T12:00:00Z",
      },
      {
        // LIVE match must NOT count in standings
        id: "m3",
        homeTeamId: "a",
        awayTeamId: "c",
        status: "LIVE",
        homeScore: 4,
        awayScore: 0,
        resultConfirmedAt: null,
      },
    ];

    const standings = computeGroupStandings(teams, matches);
    expect(standings[0]?.teamId).toBe("a");
    expect(standings[0]?.points).toBe(3);
    expect(standings[0]?.goalDifference).toBe(2);
    expect(standings[0]?.played).toBe(1);

    // Beta (1 pt, GD -2, GF 1) vs Gamma (1 pt, GD 0, GF 1) -> Gamma leads on GD
    expect(standings[1]?.teamId).toBe("c");
    expect(standings[1]?.points).toBe(1);
    expect(standings[1]?.goalDifference).toBe(0);

    expect(standings[2]?.teamId).toBe("b");
    expect(standings[2]?.points).toBe(1);
    expect(standings[2]?.goalDifference).toBe(-2);
  });

  it("flags unresolved ties for organizer resolution instead of arbitrarily picking a winner", () => {
    const teams = [makeTeam("a", "Alpha"), makeTeam("b", "Beta")];
    const matches: GroupMatchInput[] = [
      {
        id: "m1",
        homeTeamId: "a",
        awayTeamId: "b",
        status: "FINISHED",
        homeScore: 1,
        awayScore: 1,
        resultConfirmedAt: "2026-05-01T12:00:00Z",
      },
    ];

    const unresolved = computeGroupStandings(teams, matches);
    expect(unresolved[0]?.needsOrganizerTiebreak).toBe(true);
    expect(unresolved[1]?.needsOrganizerTiebreak).toBe(true);
    expect(unresolved[0]?.rank).toBe(1);
    expect(unresolved[1]?.rank).toBe(1);

    // After organizer records explicit tie-break decision
    const resolved = computeGroupStandings(
      [makeTeam("a", "Alpha", 2), makeTeam("b", "Beta", 1)],
      matches
    );
    expect(resolved[0]?.teamId).toBe("b");
    expect(resolved[0]?.needsOrganizerTiebreak).toBe(false);
    expect(resolved[1]?.teamId).toBe("a");
    expect(resolved[1]?.rank).toBe(2);
  });
});

describe("Tournament Engine — Knockout Progression", () => {
  it("rejects knockout draw without penalties and resolves draw with valid shootout", () => {
    expect(() =>
      resolveKnockoutMatch({
        id: "sf1",
        stage: "SEMIFINAL",
        homeTeamId: "t1",
        awayTeamId: "t2",
        homeScore: 1,
        awayScore: 1,
        homePenalties: null,
        awayPenalties: null,
        nextMatchId: "final",
        nextMatchSlot: "HOME",
        loserNextMatchId: "third",
        loserNextMatchSlot: "HOME",
      })
    ).toThrow(/penalty shootout/i);

    const resolved = resolveKnockoutMatch({
      id: "sf1",
      stage: "SEMIFINAL",
      homeTeamId: "t1",
      awayTeamId: "t2",
      homeScore: 1,
      awayScore: 1,
      homePenalties: 4,
      awayPenalties: 5,
      nextMatchId: "final",
      nextMatchSlot: "HOME",
      loserNextMatchId: "third",
      loserNextMatchSlot: "HOME",
    });

    expect(resolved.winnerTeamId).toBe("t2");
    expect(resolved.loserTeamId).toBe("t1");
    expect(resolved.decidedByPenalties).toBe(true);
    expect(resolved.winnerAdvance).toEqual({
      matchId: "final",
      slot: "HOME",
      teamId: "t2",
    });
    expect(resolved.loserAdvance).toEqual({
      matchId: "third",
      slot: "HOME",
      teamId: "t1",
    });
  });

  it("validates match status transitions cleanly", () => {
    expect(isValidMatchStatusTransition("SCHEDULED", "LIVE")).toBe(true);
    expect(isValidMatchStatusTransition("LIVE", "FINISHED")).toBe(true);
    expect(isValidMatchStatusTransition("FINISHED", "LIVE")).toBe(false);
  });
});

describe("Bank Ranking Engine", () => {
  it("applies pilot scoring (100/70/50/30/10) and allows only one counted team per bank per tournament", () => {
    const awards = computeTournamentRankingAwards([
      { bankId: "bank-1", teamId: "team-1a", placement: 1 },
      { bankId: "bank-2", teamId: "team-2a", placement: 2 },
      // Duplicate second team from bank-1 must be ignored under pilot maxCountedTeamsPerBank=1
      { bankId: "bank-1", teamId: "team-1b", placement: 3 },
      { bankId: "bank-3", teamId: "team-3a", placement: 3 },
      { bankId: "bank-4", teamId: "team-4a", placement: 4 },
      { bankId: "bank-5", teamId: "team-5a", placement: 5 },
    ]);

    expect(awards).toHaveLength(5);
    expect(awards.find((a) => a.bankId === "bank-1")?.pointsAwarded).toBe(100);
    expect(awards.find((a) => a.bankId === "bank-2")?.pointsAwarded).toBe(70);
    expect(awards.find((a) => a.bankId === "bank-3")?.pointsAwarded).toBe(50);
    expect(awards.find((a) => a.bankId === "bank-4")?.pointsAwarded).toBe(30);
    expect(awards.find((a) => a.bankId === "bank-5")?.pointsAwarded).toBe(10);
    expect(awards[0]?.policySnapshot.isPilotPolicy).toBe(true);
  });

  it("aggregates multi-tournament season standings by points then titles", () => {
    const table = aggregateBankRankings([
      {
        bankId: "b1",
        bankName: "Bank One",
        shortName: "B1",
        bankSlug: "bank-one",
        logoUrl: null,
        placement: 2,
        pointsAwarded: 70,
      },
      {
        bankId: "b1",
        bankName: "Bank One",
        shortName: "B1",
        bankSlug: "bank-one",
        logoUrl: null,
        placement: 4,
        pointsAwarded: 30,
      },
      {
        bankId: "b2",
        bankName: "Bank Two",
        shortName: "B2",
        bankSlug: "bank-two",
        logoUrl: null,
        placement: 1,
        pointsAwarded: 100,
      },
    ]);

    // Both have 100 pts; Bank Two wins tie-breaker with 1 championship vs 0
    expect(table[0]?.bankId).toBe("b2");
    expect(table[0]?.totalPoints).toBe(100);
    expect(table[0]?.championships).toBe(1);
    expect(table[1]?.bankId).toBe("b1");
    expect(table[1]?.totalPoints).toBe(100);
  });
});

describe("Security Primitives", () => {
  it("hashes and verifies passwords via scrypt", () => {
    const hash = hashPassword("StrongPass#2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongPass#2026", hash)).toBe(true);
    expect(verifyPassword("WrongPass#2026", hash)).toBe(false);
  });

  it("accepts structurally valid PNG/JPEG images and rejects truncated stubs or SVG XSS payloads", () => {
    const validPng = new Uint8Array(
      Buffer.from(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
        "hex"
      )
    );
    expect(validateSafeImageBytes(validPng).ok).toBe(true);

    const truncatedPngStub = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(validateSafeImageBytes(truncatedPngStub).ok).toBe(false);

    const svgPayload = new TextEncoder().encode("<svg onload=alert(1)></svg>");
    expect(validateSafeImageBytes(svgPayload).ok).toBe(false);
  });

  it("enforces sliding-window rate limits", () => {
    resetRateLimiter();
    expect(checkRateLimit("k", 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit("k", 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit("k", 2, 10_000).allowed).toBe(false);
  });
});
