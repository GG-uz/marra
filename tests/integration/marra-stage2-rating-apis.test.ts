import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import {
  closeSeasonAndStartNextTx,
  completeAcademicCompetitionTx,
  completeTournamentTx,
  confirmMatchResultTx,
  createStandaloneMatchTx,
} from "@/lib/db/tournament-ops";
import { GET as getRankingsRoute } from "@/app/api/rankings/route";
import { GET as getOrganizationRoute } from "@/app/api/organizations/[slug]/route";
import { GET as getBankCompatRoute } from "@/app/api/banks/[id]/route";
import { GET as getSeasonsRoute } from "@/app/api/seasons/route";
import { GET as getDisciplinesRoute } from "@/app/api/disciplines/route";
import { getTournamentDetail } from "@/lib/db/queries";
import sitemap from "@/app/sitemap";
import type { SessionUser } from "@/types/domain";

describe("MARRA Stage 2 — Transactional Rating Wiring & Public Rating APIs (PGlite + bsl_app_runtime RLS)", () => {
  let adminActor: SessionUser;
  let organizerActor: SessionUser;
  let managerActor: SessionUser;

  let season2026Id: string;
  let footballId: string;
  let volleyballId: string;
  let chessId: string;
  let mathId: string;
  let itAlgoId: string;

  let orgAId: string;
  let orgBId: string;
  let orgCId: string;
  let orgDId: string;
  let orgEId: string;
  let orgFId: string;
  let corpOrgId: string;

  let fbTeamA: string;
  let fbTeamB: string;
  let fbTeamC: string;
  let fbTeamD: string;
  let vbTeamA: string;
  let vbTeamB: string;
  let chessTeamE: string;
  let chessTeamF: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

    const discsRes = await query<{ id: string; slug: string }>(
      "SELECT id, slug FROM disciplines"
    );
    const discMap = new Map(discsRes.rows.map((d) => [d.slug, d.id]));
    footballId = discMap.get("football")!;
    volleyballId = discMap.get("volleyball")!;
    chessId = discMap.get("chess")!;
    mathId = discMap.get("mathematics")!;
    itAlgoId = discMap.get("it-algorithms")!;

    const passHash = hashPassword("MarraStage2!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('admin.s2@marra.test', $1, 'MARRA Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const organizerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org.s2@marra.test', $1, 'MARRA Organizer', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    season2026Id = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('MARRA Season 2026', 'marra-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    const insertOrg = async (
      name: string,
      shortName: string,
      slug: string,
      type: "UNIVERSITY" | "CORPORATE" = "UNIVERSITY"
    ) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at, verified_by)
           VALUES ($1, $2, $3, $4, 'Tashkent', 'VERIFIED', NOW(), $5) RETURNING id`,
          [name, shortName, slug, type, adminId]
        )
      ).rows[0]!.id;

    orgAId = await insertOrg("TEAM University", "TEAM", "team-uni");
    orgBId = await insertOrg("WIUT Tashkent", "WIUT", "wiut-uni");
    orgCId = await insertOrg("INHA Tashkent", "INHA", "inha-uni");
    orgDId = await insertOrg("TUIT Tashkent", "TUIT", "tuit-uni");
    orgEId = await insertOrg("Floor University E", "FLRE", "floor-e");
    orgFId = await insertOrg("Floor University F", "FLRF", "floor-f");
    corpOrgId = await insertOrg("Uzum Corporate Club", "UZUM", "uzum-corp", "CORPORATE");

    const mgrId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr.a@marra.test', $1, 'Manager A', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), orgAId]
      )
    ).rows[0]!.id;

    const insertTeam = async (
      orgId: string,
      discId: string,
      name: string,
      code: string
    ) =>
      (
        await query<{ id: string }>(
          `INSERT INTO teams (organization_id, discipline_id, name, short_code)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [orgId, discId, name, code]
        )
      ).rows[0]!.id;

    fbTeamA = await insertTeam(orgAId, footballId, "TEAM FC", "TFC");
    fbTeamB = await insertTeam(orgBId, footballId, "WIUT FC", "WFC");
    fbTeamC = await insertTeam(orgCId, footballId, "INHA FC", "IFC");
    fbTeamD = await insertTeam(orgDId, footballId, "TUIT FC", "TUFC");
    vbTeamA = await insertTeam(orgAId, volleyballId, "TEAM Volley", "TVB");
    vbTeamB = await insertTeam(orgBId, volleyballId, "WIUT Volley", "WVB");
    chessTeamE = await insertTeam(orgEId, chessId, "Floor E Chess", "FEC");
    chessTeamF = await insertTeam(orgFId, chessId, "Floor F Chess", "FFC");

    adminActor = {
      id: adminId,
      email: "admin.s2@marra.test",
      fullName: "MARRA Admin",
      role: "SUPER_ADMIN",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerActor = {
      id: organizerId,
      email: "org.s2@marra.test",
      fullName: "MARRA Organizer",
      role: "ORGANIZER",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    managerActor = {
      id: mgrId,
      email: "mgr.a@marra.test",
      fullName: "Manager A",
      role: "ORG_MANAGER",
      organizationId: orgAId,
      bankId: orgAId,
      bankName: "TEAM University",
      bankSlug: "team-uni",
      bankStatus: "VERIFIED",
    };
  });

  afterAll(async () => {
    await closeDb();
  });

  it("creates standalone rated matches resolving orgs via teams, applies MARRA match points (500 M floor), and prevents double-rating on amendments", async () => {
    // RBAC: ORG_MANAGER cannot create standalone matches
    await expect(
      createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: fbTeamA,
        awayTeamId: fbTeamB,
        actor: managerActor,
      })
    ).rejects.toThrow(/only organizers or super administrators/i);

    // Discipline mismatch rejected
    await expect(
      createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: fbTeamA,
        awayTeamId: vbTeamB,
        actor: organizerActor,
      })
    ).rejects.toThrow(/same|match discipline/i);

    // Create standalone FRIENDLY rated match A vs B
    const m1 = await createStandaloneMatchTx({
      disciplineId: footballId,
      homeTeamId: fbTeamA,
      awayTeamId: fbTeamB,
      matchType: "FRIENDLY",
      isRated: true,
      actor: organizerActor,
    });
    expect(m1.tournamentId).toBeNull();
    expect(m1.homeOrganizationId).toBe(orgAId);
    expect(m1.awayOrganizationId).toBe(orgBId);
    expect(m1.isRated).toBe(true);

    // Confirm 2-1: equal 1000 vs 1000 -> A: +150 (1150), B: -75 (925)
    const r1 = await confirmMatchResultTx({
      matchId: m1.id,
      homeScore: 2,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(r1.ratingStatus).toBe("APPLIED");
    expect(r1.eloResult?.kFactor).toBe(150);
    expect(r1.eloResult?.homeDelta).toBe(150);
    expect(r1.eloResult?.homeAfter).toBe(1150);
    expect(r1.eloResult?.awayDelta).toBe(-75);
    expect(r1.eloResult?.awayAfter).toBe(925);

    const ratingsAB = await query<{
      organization_id: string;
      rating_m: number;
      peak_rating_m: number;
      rated_events_count: number;
      wins: number;
      draws: number;
      losses: number;
    }>(
      `SELECT organization_id, rating_m, peak_rating_m, rated_events_count, wins, draws, losses
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2`,
      [season2026Id, footballId]
    );
    const rowA = ratingsAB.rows.find((r) => r.organization_id === orgAId)!;
    const rowB = ratingsAB.rows.find((r) => r.organization_id === orgBId)!;
    expect(rowA).toMatchObject({
      rating_m: 1150,
      peak_rating_m: 1150,
      rated_events_count: 1,
      wins: 1,
      draws: 0,
      losses: 0,
    });
    expect(rowB).toMatchObject({
      rating_m: 925,
      peak_rating_m: 1000,
      rated_events_count: 1,
      wins: 0,
      draws: 0,
      losses: 1,
    });

    // Ledger must have exactly 2 ELO_MATCH rows for m1
    const ledgerM1 = await query<{
      organization_id: string;
      delta: number;
      rating_after: number;
      meta_json: { opponentOrganizationId: string };
    }>(
      `SELECT organization_id, delta, rating_after, meta_json
       FROM rating_ledger
       WHERE source_type = 'ELO_MATCH' AND source_id = $1`,
      [m1.id]
    );
    expect(ledgerM1.rows).toHaveLength(2);
    expect(
      ledgerM1.rows.find((l) => l.organization_id === orgAId)?.meta_json
        .opponentOrganizationId
    ).toBe(orgBId);

    // Re-confirming (amendment) must NOT double-apply ELO
    const amended = await confirmMatchResultTx({
      matchId: m1.id,
      homeScore: 3,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(amended.ratingStatus).toBe("ALREADY_RATED");
    const ledgerAfterAmend = await query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM rating_ledger WHERE source_id = $1",
      [m1.id]
    );
    expect(Number(ledgerAfterAmend.rows[0]?.cnt)).toBe(2);

    // Correcting the score so the OTHER side wins re-rates the match from the
    // original pre-match ratings (1000 vs 1000): B +150 -> 1150, A -75 -> 925.
    const readAB = async () => {
      const res = await query<{
        organization_id: string;
        rating_m: number;
        wins: number;
        losses: number;
      }>(
        `SELECT organization_id, rating_m, wins, losses
         FROM organization_discipline_ratings
         WHERE season_id = $1 AND discipline_id = $2
           AND organization_id = ANY($3::uuid[])`,
        [season2026Id, footballId, [orgAId, orgBId]]
      );
      return {
        a: res.rows.find((r) => r.organization_id === orgAId)!,
        b: res.rows.find((r) => r.organization_id === orgBId)!,
      };
    };
    const countLedger = async () =>
      Number(
        (
          await query<{ cnt: string }>(
            "SELECT COUNT(*)::text AS cnt FROM rating_ledger WHERE source_id = $1",
            [m1.id]
          )
        ).rows[0]?.cnt
      );

    const flipped = await confirmMatchResultTx({
      matchId: m1.id,
      homeScore: 1,
      awayScore: 2,
      actor: organizerActor,
    });
    expect(flipped.ratingStatus).toBe("CORRECTED");
    expect(flipped.homeDelta).toBe(-225);
    expect(flipped.awayDelta).toBe(225);
    let ab = await readAB();
    expect(ab.a).toMatchObject({ rating_m: 925, wins: 0, losses: 1 });
    expect(ab.b).toMatchObject({ rating_m: 1150, wins: 1, losses: 0 });
    expect(await countLedger()).toBe(4);
    const correctionRows = await query<{ source_type: string; meta_json: { reason: string } }>(
      `SELECT source_type, meta_json FROM rating_ledger
       WHERE source_id = $1 AND source_type = 'MANUAL_ADJUSTMENT'`,
      [m1.id]
    );
    expect(correctionRows.rows).toHaveLength(2);
    expect(correctionRows.rows[0]?.meta_json.reason).toBe("MATCH_RESULT_CORRECTION");

    // Same outcome again (0:3, still B wins): nothing moves.
    const sameOutcome = await confirmMatchResultTx({
      matchId: m1.id,
      homeScore: 0,
      awayScore: 3,
      actor: organizerActor,
    });
    expect(sameOutcome.ratingStatus).toBe("ALREADY_RATED");
    expect(await countLedger()).toBe(4);

    // Back to the original outcome: ratings and records return to the first values.
    const restored = await confirmMatchResultTx({
      matchId: m1.id,
      homeScore: 2,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(restored.ratingStatus).toBe("CORRECTED");
    ab = await readAB();
    expect(ab.a).toMatchObject({ rating_m: 1150, wins: 1, losses: 0 });
    expect(ab.b).toMatchObject({ rating_m: 925, wins: 0, losses: 1 });
    expect(await countLedger()).toBe(6);

    // 500 M floor: E (504) loses to F (504) -> clamped at 500 (delta = -4)
    await query(
      `INSERT INTO organization_discipline_ratings (season_id, organization_id, discipline_id, rating_m, peak_rating_m, rated_events_count)
       VALUES
         ($1, $2, $4, 504, 1000, 3),
         ($1, $3, $4, 504, 1000, 3)`,
      [season2026Id, orgEId, orgFId, chessId]
    );
    const floorMatch = await createStandaloneMatchTx({
      disciplineId: chessId,
      homeTeamId: chessTeamE,
      awayTeamId: chessTeamF,
      matchType: "CHAMPIONSHIP",
      isRated: true,
      actor: organizerActor,
    });
    const floorRes = await confirmMatchResultTx({
      matchId: floorMatch.id,
      homeScore: 0,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(floorRes.ratingStatus).toBe("APPLIED");
    expect(floorRes.eloResult?.homeAfter).toBe(500);
    expect(floorRes.eloResult?.homeDelta).toBe(-4);
    expect(floorRes.eloResult?.awayDelta).toBe(150);
    expect(floorRes.eloResult?.awayAfter).toBe(654);
  });

  it("keeps QUALIFICATION matches strictly unrated with zero rating delta and zero ledger rows", async () => {
    const qMatch = await createStandaloneMatchTx({
      disciplineId: footballId,
      homeTeamId: fbTeamC,
      awayTeamId: fbTeamD,
      matchType: "QUALIFICATION",
      isRated: true, // must be forced to false
      actor: organizerActor,
    });
    expect(qMatch.isRated).toBe(false);
    expect(qMatch.stage).toBe("QUALIFICATION");

    const res = await confirmMatchResultTx({
      matchId: qMatch.id,
      homeScore: 4,
      awayScore: 0,
      actor: organizerActor,
    });
    expect(res.ratingStatus).toBe("QUALIFICATION_UNRATED");
    expect(res.eloResult).toBeNull();

    const ledgerRes = await query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM rating_ledger WHERE source_id = $1",
      [qMatch.id]
    );
    expect(Number(ledgerRes.rows[0]?.cnt)).toBe(0);

    const ratingCD = await query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2 AND organization_id = ANY($3::uuid[])`,
      [season2026Id, footballId, [orgCId, orgDId]]
    );
    expect(Number(ratingCD.rows[0]?.cnt)).toBe(0);
  });

  it("enforces anti-farm cooldown (requires >= 2 intervening rated opponents for BOTH organizations) and logs antiFarmBlocked in audit_logs", async () => {
    // Immediate rematch A vs B must be blocked by anti-farm while still confirming the match
    const rematch1 = await createStandaloneMatchTx({
      disciplineId: footballId,
      homeTeamId: fbTeamA,
      awayTeamId: fbTeamB,
      matchType: "FRIENDLY",
      actor: organizerActor,
    });
    const rBlocked1 = await confirmMatchResultTx({
      matchId: rematch1.id,
      homeScore: 1,
      awayScore: 0,
      actor: organizerActor,
    });
    expect(rBlocked1.ratingStatus).toBe("ANTI_FARM_BLOCKED");
    expect(rBlocked1.winnerTeamId).toBe(fbTeamA);
    expect(rBlocked1.eloResult).toBeNull();

    // Confirm audit_logs recorded antiFarmBlocked: true
    const auditRow = await query<{ after_json: { antiFarmBlocked?: boolean } }>(
      `SELECT after_json FROM audit_logs
       WHERE entity_id = $1 AND action = 'MATCH_RESULT_CONFIRMED'
       ORDER BY created_at DESC LIMIT 1`,
      [rematch1.id]
    );
    expect(auditRow.rows[0]?.after_json.antiFarmBlocked).toBe(true);

    // Ratings and rated_events_count for A & B remained unchanged (1150 / 925, 1 event each)
    const afterBlocked = await query<{
      organization_id: string;
      rating_m: number;
      rated_events_count: number;
    }>(
      `SELECT organization_id, rating_m, rated_events_count
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2 AND organization_id = ANY($3::uuid[])`,
      [season2026Id, footballId, [orgAId, orgBId]]
    );
    expect(
      afterBlocked.rows.find((r) => r.organization_id === orgAId)
    ).toMatchObject({ rating_m: 1150, rated_events_count: 1 });
    expect(
      afterBlocked.rows.find((r) => r.organization_id === orgBId)
    ).toMatchObject({ rating_m: 925, rated_events_count: 1 });

    // Intervening matches: A plays C & D (2 others); B plays only C (1 other)
    const playMatch = async (homeTeamId: string, awayTeamId: string, hs: number, as: number) => {
      const m = await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId,
        awayTeamId,
        matchType: "FRIENDLY",
        actor: organizerActor,
      });
      return confirmMatchResultTx({
        matchId: m.id,
        homeScore: hs,
        awayScore: as,
        actor: organizerActor,
      });
    };

    expect((await playMatch(fbTeamA, fbTeamC, 2, 0)).ratingStatus).toBe("APPLIED");
    expect((await playMatch(fbTeamA, fbTeamD, 2, 1)).ratingStatus).toBe("APPLIED");
    expect((await playMatch(fbTeamB, fbTeamC, 1, 1)).ratingStatus).toBe("APPLIED");

    // A has 2 intervening, B has only 1 -> rematch A vs B STILL blocked!
    expect((await playMatch(fbTeamA, fbTeamB, 1, 0)).ratingStatus).toBe(
      "ANTI_FARM_BLOCKED"
    );

    // Now B plays D (2nd intervening opponent for B)
    expect((await playMatch(fbTeamB, fbTeamD, 2, 1)).ratingStatus).toBe("APPLIED");

    // Now BOTH A and B have >= 2 intervening rated opponents -> rematch A vs B ALLOWED!
    const allowedRematch = await playMatch(fbTeamA, fbTeamB, 2, 0);
    expect(allowedRematch.ratingStatus).toBe("APPLIED");
    expect(allowedRematch.eloResult?.homeDelta).toBeGreaterThan(0);

    // A friendly A vs B right now would be blocked again, but an official
    // MARRA tournament match between the same pair always counts.
    const cupId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug,
           format, status, scoring_mode, tier, is_rated, max_teams
         )
         VALUES ($1, $2, $3, 'Repeat Pairing Cup', 'repeat-pairing-cup', 'LEAGUE', 'ACTIVE', 'ELO', 'LOCAL', TRUE, 8)
         RETURNING id`,
        [season2026Id, footballId, organizerActor.id]
      )
    ).rows[0]!.id;
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
       VALUES ($1, $2, $3, 'APPROVED'), ($1, $4, $5, 'APPROVED')`,
      [cupId, fbTeamA, orgAId, fbTeamB, orgBId]
    );
    const cupMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, match_type, is_rated,
           round_name, match_number, home_team_id, away_team_id, status
         )
         VALUES ($1, $2, $3, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Round 1', 1, $4, $5, 'SCHEDULED')
         RETURNING id`,
        [cupId, footballId, season2026Id, fbTeamA, fbTeamB]
      )
    ).rows[0]!.id;
    const cupResult = await confirmMatchResultTx({
      matchId: cupMatchId,
      homeScore: 1,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(cupResult.ratingStatus).toBe("APPLIED");

    // Play 1 more rated match for A (A vs C — since A played D and B since C, and C played B and let's give C a match vs D first)
    // so A reaches 6 rated football matches (the cup match above included)
    expect((await playMatch(fbTeamC, fbTeamD, 1, 0)).ratingStatus).toBe("APPLIED");
    expect((await playMatch(fbTeamA, fbTeamC, 3, 1)).ratingStatus).toBe("APPLIED");
  });

  it("completes Academic Olympiads & Non-ELO tournaments starting from 1000 M + awarded points, and respects 0 completed olympiads guard", async () => {
    // Insert a stray rating row in mathematics with 0 completed olympiads to prove
    // User Refinement #3: when totalAvailableOlympiadsInDiscipline === 0, NO org qualifies as active!
    await query(
      `INSERT INTO organization_discipline_ratings (season_id, organization_id, discipline_id, rating_m, peak_rating_m, rated_events_count)
       VALUES ($1, $2, $3, 1200, 1200, 2)`,
      [season2026Id, orgAId, mathId]
    );

    const beforeOlympiadResp = await getRankingsRoute(
      new Request("http://localhost/api/rankings?mode=overall&orgType=UNIVERSITY")
    );
    expect(beforeOlympiadResp.status).toBe(200);
    const beforeBody = (await beforeOlympiadResp.json()) as {
      rankings: {
        organizationId: string;
        activeSportsCount: number;
        sportsMatchesPlayed: number;
        activeAcademicsCount: number;
        academicsScore: number;
        sportsScore: number;
      }[];
    };
    const teamABefore = beforeBody.rankings.find(
      (r) => r.organizationId === orgAId
    )!;
    expect(teamABefore.activeSportsCount).toBe(1); // Football has 6 rated matches
    // Progress shown to visitors counts sport matches only, not the stray olympiad row
    expect(teamABefore.sportsMatchesPlayed).toBe(6);
    expect(teamABefore.sportsScore).toBeGreaterThan(0);
    expect(teamABefore.activeAcademicsCount).toBe(0); // 0 completed olympiads -> ineligible!
    expect(teamABefore.academicsScore).toBe(0);

    // Create NATIONAL Academic Olympiad in it-algorithms
    const olympiadId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug,
           format, status, scoring_mode, tier, is_rated, max_teams
         )
         VALUES ($1, $2, $3, 'National Algorithms Olympiad 2026', 'nat-algo-2026', 'LEAGUE', 'ACTIVE', 'NON_ELO', 'NATIONAL', TRUE, 16)
         RETURNING id`,
        [season2026Id, itAlgoId, organizerActor.id]
      )
    ).rows[0]!.id;

    const compResult = await completeAcademicCompetitionTx({
      tournamentId: olympiadId,
      placements: [
        { organizationId: orgAId, placement: 1, score: 950 },
        { organizationId: orgBId, placement: 2, score: 880 },
        { organizationId: orgCId, placement: 3, score: 810 },
        { organizationId: orgDId, placement: 4, score: 740 },
      ],
      actor: organizerActor,
    });
    expect(compResult.placementsCount).toBe(4);
    expect(compResult.awards).toHaveLength(4);
    expect(compResult.ratingLedgerApplied).toHaveLength(4);

    // Verify User Refinement #2: starts from START_RATING = 1000 + NATIONAL points (250/150/100/50)
    const algoRatings = await query<{
      organization_id: string;
      rating_m: number;
      peak_rating_m: number;
      rated_events_count: number;
    }>(
      `SELECT organization_id, rating_m, peak_rating_m, rated_events_count
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2`,
      [season2026Id, itAlgoId]
    );
    expect(
      algoRatings.rows.find((r) => r.organization_id === orgAId)
    ).toMatchObject({ rating_m: 1250, peak_rating_m: 1250, rated_events_count: 1 });
    expect(
      algoRatings.rows.find((r) => r.organization_id === orgBId)
    ).toMatchObject({ rating_m: 1150, peak_rating_m: 1150, rated_events_count: 1 });
    expect(
      algoRatings.rows.find((r) => r.organization_id === orgCId)
    ).toMatchObject({ rating_m: 1100, peak_rating_m: 1100, rated_events_count: 1 });
    expect(
      algoRatings.rows.find((r) => r.organization_id === orgDId)
    ).toMatchObject({ rating_m: 1050, peak_rating_m: 1050, rated_events_count: 1 });

    // Verify competition_placements & NON_ELO_TOURNAMENT rating_ledger entries
    const placementsDb = await query<{ organization_id: string; placement: number; score: string }>(
      "SELECT organization_id, placement, score::text AS score FROM competition_placements WHERE tournament_id = $1",
      [olympiadId]
    );
    expect(placementsDb.rows).toHaveLength(4);
    expect(
      Number(placementsDb.rows.find((p) => p.organization_id === orgAId)?.score)
    ).toBe(950);

    // Public unauthenticated visitor (actor = null -> bsl_app_runtime GUEST RLS) must see ordered Olympiad placements & awarded M-points
    const publicOlympiadDetail = await getTournamentDetail("nat-algo-2026", null);
    expect(publicOlympiadDetail).not.toBeNull();
    expect(publicOlympiadDetail!.tournament.scoringMode).toBe("NON_ELO");
    expect(publicOlympiadDetail!.tournament.disciplineCategory).toBe("ACADEMICS");
    expect(publicOlympiadDetail!.tournament.tier).toBe("NATIONAL");
    expect(publicOlympiadDetail!.placements).toHaveLength(4);
    expect(
      publicOlympiadDetail!.placements.map((p) => ({
        placement: p.placement,
        slug: p.organizationSlug,
        type: p.organizationType,
        score: p.score,
        pointsAwarded: p.pointsAwarded,
      }))
    ).toEqual([
      { placement: 1, slug: "team-uni", type: "UNIVERSITY", score: 950, pointsAwarded: 250 },
      { placement: 2, slug: "wiut-uni", type: "UNIVERSITY", score: 880, pointsAwarded: 150 },
      { placement: 3, slug: "inha-uni", type: "UNIVERSITY", score: 810, pointsAwarded: 100 },
      { placement: 4, slug: "tuit-uni", type: "UNIVERSITY", score: 740, pointsAwarded: 50 },
    ]);

    // Sitemap must list canonical MARRA static + dynamic routes and ZERO stale /banks paths
    const prevAppUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    try {
      const sitemapEntries = await sitemap();
      const urls = sitemapEntries.map((entry) => entry.url);
      expect(urls).toEqual(
        expect.arrayContaining([
          "https://marraapp.uz/",
          "https://marraapp.uz/rankings",
          "https://marraapp.uz/tournaments",
          "https://marraapp.uz/organizations",
          "https://marraapp.uz/for-organizations",
          "https://marraapp.uz/tournaments/nat-algo-2026",
          "https://marraapp.uz/organizations/team-uni",
        ])
      );
      expect(urls.some((u) => u.includes("/banks"))).toBe(false);
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }

    const ledgerOlympiad = await query<{
      organization_id: string;
      rating_before: number;
      delta: number;
      rating_after: number;
    }>(
      `SELECT organization_id, rating_before, delta, rating_after
       FROM rating_ledger
       WHERE source_type = 'NON_ELO_TOURNAMENT' AND source_id = $1`,
      [olympiadId]
    );
    expect(ledgerOlympiad.rows).toHaveLength(4);
    expect(
      ledgerOlympiad.rows.find((l) => l.organization_id === orgAId)
    ).toEqual({
      organization_id: orgAId,
      rating_before: 1000,
      delta: 250,
      rating_after: 1250,
    });

    // Also test NON_ELO match-based tournament completion via completeTournamentTx (LOCAL tier: 100 / 60)
    const vbTrnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug,
           format, status, scoring_mode, tier, is_rated, max_teams
         )
         VALUES ($1, $2, $3, 'Local Volleyball Cup', 'local-vb-2026', 'KNOCKOUT', 'ACTIVE', 'NON_ELO', 'LOCAL', TRUE, 4)
         RETURNING id`,
        [season2026Id, volleyballId, organizerActor.id]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
       VALUES ($1, $2, $3, 'APPROVED'), ($1, $4, $5, 'APPROVED')`,
      [vbTrnId, vbTeamA, orgAId, vbTeamB, orgBId]
    );
    const vbFinalId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, match_type, is_rated,
           round_name, match_number, home_team_id, away_team_id, status
         )
         VALUES ($1, $2, $3, 'FINAL', 'CHAMPIONSHIP', TRUE, 'Final', 1, $4, $5, 'SCHEDULED')
         RETURNING id`,
        [vbTrnId, volleyballId, season2026Id, vbTeamA, vbTeamB]
      )
    ).rows[0]!.id;

    // Confirming a match in a NON_ELO tournament must NOT run ELO
    const vbMatchConfirm = await confirmMatchResultTx({
      matchId: vbFinalId,
      homeScore: 3,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(vbMatchConfirm.ratingStatus).toBe("UNRATED");
    expect(vbMatchConfirm.eloResult).toBeNull();

    // Completing the NON_ELO tournament awards LOCAL tier points starting from 1000 M
    const vbComplete = await completeTournamentTx({
      tournamentId: vbTrnId,
      actor: organizerActor,
    });
    expect(vbComplete.ratingLedgerApplied).toHaveLength(2);
    expect(
      vbComplete.ratingLedgerApplied.find((e) => e.organizationId === orgAId)
    ).toEqual({
      organizationId: orgAId,
      ratingBefore: 1000,
      delta: 100,
      ratingAfter: 1100,
    });
    expect(
      vbComplete.ratingLedgerApplied.find((e) => e.organizationId === orgBId)
    ).toEqual({
      organizationId: orgBId,
      ratingBefore: 1000,
      delta: 60,
      ratingAfter: 1060,
    });
  });

  it("serves public MARRA rankings, organization profiles (+ banks compat), disciplines, and seasons APIs", async () => {
    // 1. Overall rankings (UNIVERSITY default) — Team A now has BOTH Sports + Academics active!
    const overallResp = await getRankingsRoute(
      new Request("http://localhost/api/rankings?mode=overall&orgType=UNIVERSITY")
    );
    expect(overallResp.status).toBe(200);
    const overallJson = (await overallResp.json()) as {
      mode: string;
      orgType: string;
      context: {
        olympiadCountsByDiscipline: Record<string, number>;
        totalSportsDisciplinesInSeason: number;
      };
      rankings: {
        rank: number;
        organizationId: string;
        organizationType: string;
        overallScore: number;
        sportsScore: number;
        academicsScore: number;
        activeSportsCount: number;
        activeAcademicsCount: number;
        rankTier: string;
        sports: { categoryScore: number };
        academics: { categoryScore: number };
      }[];
    };
    expect(overallJson.mode).toBe("overall");
    expect(overallJson.context.olympiadCountsByDiscipline[itAlgoId]).toBe(1);
    expect(
      overallJson.rankings.every((r) => r.organizationType === "UNIVERSITY")
    ).toBe(true);
    const leader = overallJson.rankings[0]!;
    expect(leader.organizationId).toBe(orgAId);
    // A sport counts from its first rated match: football and the single
    // volleyball match both do.
    expect(leader.activeSportsCount).toBe(2);
    // Sports played in the division this season (football, volleyball, chess).
    expect(overallJson.context.totalSportsDisciplinesInSeason).toBe(3);
    // Universities: olympiads are not added to the overall score.
    expect(leader.activeAcademicsCount).toBe(0);
    expect(leader.academicsScore).toBe(0);
    expect(leader.sportsScore).toBeGreaterThan(0);
    // Universities are ranked on sport alone for now (olympiads are still
    // scored, but only schools add them to the overall score).
    expect(leader.overallScore).toBe(Math.round(leader.sports.categoryScore));

    // 2. Corporate filter & ALL filter
    const corpResp = await getRankingsRoute(
      new Request("http://localhost/api/rankings?mode=overall&orgType=CORPORATE")
    );
    const corpJson = (await corpResp.json()) as {
      context: { totalSportsDisciplinesInSeason: number };
      rankings: { organizationId: string }[];
    };
    expect(corpJson.rankings).toHaveLength(1);
    expect(corpJson.rankings[0]?.organizationId).toBe(corpOrgId);
    // No sport played in the corporate division yet: breadth is not divided
    // by the 3 sports the site lists.
    expect(corpJson.context.totalSportsDisciplinesInSeason).toBe(1);

    // 3. Discipline leaderboard (by slug and validation when missing)
    const missingDiscResp = await getRankingsRoute(
      new Request("http://localhost/api/rankings?mode=discipline")
    );
    expect(missingDiscResp.status).toBe(400);

    const fbDiscResp = await getRankingsRoute(
      new Request(
        "http://localhost/api/rankings?mode=discipline&disciplineId=football"
      )
    );
    expect(fbDiscResp.status).toBe(200);
    const fbDiscJson = (await fbDiscResp.json()) as {
      discipline: { slug: string };
      rankings: {
        organizationId: string;
        ratingM: number;
        wins: number;
        ratedEventsCount: number;
        recentDelta: number;
      }[];
    };
    expect(fbDiscJson.discipline.slug).toBe("football");
    expect(fbDiscJson.rankings[0]?.organizationId).toBe(orgAId);
    expect(fbDiscJson.rankings[0]?.ratedEventsCount).toBe(6);
    expect(fbDiscJson.rankings[0]?.recentDelta).toBeGreaterThan(0);

    // 4. Organization profile & /api/banks/[id] compatibility endpoint
    const [orgResp, bankCompatResp] = await Promise.all([
      getOrganizationRoute(
        new Request("http://localhost/api/organizations/team-uni"),
        { params: Promise.resolve({ slug: "team-uni" }) }
      ),
      getBankCompatRoute(
        new Request("http://localhost/api/banks/team-uni"),
        { params: Promise.resolve({ id: "team-uni" }) }
      ),
    ]);
    expect(orgResp.status).toBe(200);
    expect(bankCompatResp.status).toBe(200);
    const orgJson = (await orgResp.json()) as {
      organization: { id: string; slug: string; type: string };
      currentRatings: {
        overallScore: number;
        sportsScore: number;
        academicsScore: number;
        sports: unknown[];
        academics: unknown[];
      };
      recentLedger: unknown[];
      trophiesAndPlacements: unknown[];
    };
    const compatJson = (await bankCompatResp.json()) as typeof orgJson;
    expect(orgJson.organization.id).toBe(orgAId);
    expect(orgJson.currentRatings.overallScore).toBe(leader.overallScore);
    expect(orgJson.recentLedger.length).toBeGreaterThan(0);
    expect(orgJson.trophiesAndPlacements.length).toBeGreaterThanOrEqual(2);
    expect(compatJson.organization.id).toBe(orgJson.organization.id);
    expect(compatJson.currentRatings.overallScore).toBe(
      orgJson.currentRatings.overallScore
    );

    // 5. Disciplines API
    const discAllResp = await getDisciplinesRoute(
      new Request("http://localhost/api/disciplines")
    );
    expect(discAllResp.status).toBe(200);
    const discAllJson = (await discAllResp.json()) as {
      disciplines: { category: string }[];
      grouped: { SPORTS: unknown[]; ACADEMICS: unknown[] };
    };
    expect(discAllJson.grouped.SPORTS.length).toBeGreaterThanOrEqual(3);
    expect(discAllJson.grouped.ACADEMICS.length).toBeGreaterThanOrEqual(2);

    const discAcadResp = await getDisciplinesRoute(
      new Request("http://localhost/api/disciplines?category=ACADEMICS")
    );
    const discAcadJson = (await discAcadResp.json()) as {
      disciplines: { category: string }[];
    };
    expect(discAcadJson.disciplines.every((d) => d.category === "ACADEMICS")).toBe(
      true
    );

    // 6. Seasons API
    const seasonsResp = await getSeasonsRoute();
    expect(seasonsResp.status).toBe(200);
    const seasonsJson = (await seasonsResp.json()) as {
      seasons: {
        id: string;
        isActive: boolean;
        organizationsCount: number;
        completedCompetitionsCount: number;
        leader: { organizationId: string; overallScore: number } | null;
      }[];
    };
    expect(seasonsJson.seasons).toHaveLength(1);
    expect(seasonsJson.seasons[0]?.id).toBe(season2026Id);
    expect(seasonsJson.seasons[0]?.completedCompetitionsCount).toBe(2);
    expect(seasonsJson.seasons[0]?.leader?.organizationId).toBe(orgAId);
  });

  it("closes active season with the 15%-above-1000 carry-over, resets event/W/D/L counters & peak_rating_m, and preserves historical season intact", async () => {
    // RBAC: ORGANIZER cannot execute season reset
    await expect(
      closeSeasonAndStartNextTx({
        closingSeasonId: season2026Id,
        nextSeason: {
          name: "Unauthorized Season",
          year: 2027,
          startsAt: "2027-01-01T00:00:00Z",
          endsAt: "2027-12-31T23:59:59Z",
        },
        actor: organizerActor,
      })
    ).rejects.toThrow(/super administrator/i);

    // Seed benchmark values on orgC (4000, peak 4120, 9 events) and orgD (800, peak 1000, 5 losses) in chess
    await query(
      `INSERT INTO organization_discipline_ratings (
         season_id, organization_id, discipline_id,
         rating_m, peak_rating_m, rated_events_count, wins, draws, losses
       )
       VALUES
         ($1, $2, $4, 4000, 4120, 9, 6, 1, 2),
         ($1, $3, $4, 800, 1000, 5, 0, 0, 5)
       ON CONFLICT (season_id, organization_id, discipline_id) DO UPDATE
         SET rating_m = EXCLUDED.rating_m,
             peak_rating_m = EXCLUDED.peak_rating_m,
             rated_events_count = EXCLUDED.rated_events_count,
             wins = EXCLUDED.wins,
             draws = EXCLUDED.draws,
             losses = EXCLUDED.losses`,
      [season2026Id, orgCId, orgDId, chessId]
    );

    const oldLedgerCount = Number(
      (
        await query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM rating_ledger WHERE season_id = $1",
          [season2026Id]
        )
      ).rows[0]?.cnt
    );

    // Capture Season 2026 leader after seeding 4000 M chess benchmark (orgC overtakes orgA in Overall)
    const seasonsBeforeReset = (await (await getSeasonsRoute()).json()) as {
      seasons: { id: string; leader: { organizationId: string } | null }[];
    };
    const season2026LeaderBeforeReset =
      seasonsBeforeReset.seasons.find((s) => s.id === season2026Id)?.leader
        ?.organizationId ?? null;
    expect(season2026LeaderBeforeReset).toBe(orgCId);

    const resetResult = await closeSeasonAndStartNextTx({
      closingSeasonId: season2026Id,
      nextSeason: {
        name: "MARRA Season 2027",
        slug: "marra-2027",
        year: 2027,
        startsAt: "2027-01-01T00:00:00Z",
        endsAt: "2027-12-31T23:59:59Z",
      },
      actor: adminActor,
    });

    expect(resetResult.closedSeason.id).toBe(season2026Id);
    expect(resetResult.nextSeason.isActive).toBe(true);
    expect(resetResult.resetCount).toBeGreaterThan(0);

    const nextSeasonId = resetResult.nextSeason.id;

    // 4000 -> 3550 (delta -450); 800 stays 800 (nothing above 1000 to burn);
    // 800 -> 940 (delta +140), peak_rating_m = 940, rated_events_count = 0, W/D/L = 0
    const newChessRatings = await query<{
      organization_id: string;
      rating_m: number;
      peak_rating_m: number;
      rated_events_count: number;
      wins: number;
      draws: number;
      losses: number;
    }>(
      `SELECT organization_id, rating_m, peak_rating_m, rated_events_count, wins, draws, losses
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2 AND organization_id = ANY($3::uuid[])`,
      [nextSeasonId, chessId, [orgCId, orgDId]]
    );
    expect(
      newChessRatings.rows.find((r) => r.organization_id === orgCId)
    ).toEqual({
      organization_id: orgCId,
      rating_m: 3550,
      peak_rating_m: 3550,
      rated_events_count: 0,
      wins: 0,
      draws: 0,
      losses: 0,
    });
    expect(
      newChessRatings.rows.find((r) => r.organization_id === orgDId)
    ).toEqual({
      organization_id: orgDId,
      rating_m: 800,
      peak_rating_m: 800,
      rated_events_count: 0,
      wins: 0,
      draws: 0,
      losses: 0,
    });

    // Verify SEASON_RESET entries in rating_ledger for new season
    const resetLedger = await query<{
      organization_id: string;
      rating_before: number;
      delta: number;
      rating_after: number;
    }>(
      `SELECT organization_id, rating_before, delta, rating_after
       FROM rating_ledger
       WHERE season_id = $1 AND discipline_id = $2 AND source_type = 'SEASON_RESET'
         AND organization_id = ANY($3::uuid[])`,
      [nextSeasonId, chessId, [orgCId, orgDId]]
    );
    expect(resetLedger.rows.find((r) => r.organization_id === orgCId)).toEqual({
      organization_id: orgCId,
      rating_before: 4000,
      delta: -450,
      rating_after: 3550,
    });
    expect(resetLedger.rows.find((r) => r.organization_id === orgDId)).toEqual({
      organization_id: orgDId,
      rating_before: 800,
      delta: 0,
      rating_after: 800,
    });

    // Historical Season 2026 ratings and ledger must be 100% preserved untouched
    const oldChessC = await query<{
      rating_m: number;
      peak_rating_m: number;
      rated_events_count: number;
      wins: number;
    }>(
      `SELECT rating_m, peak_rating_m, rated_events_count, wins
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND discipline_id = $2 AND organization_id = $3`,
      [season2026Id, chessId, orgCId]
    );
    expect(oldChessC.rows[0]).toEqual({
      rating_m: 4000,
      peak_rating_m: 4120,
      rated_events_count: 9,
      wins: 6,
    });

    const oldLedgerCountAfter = Number(
      (
        await query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM rating_ledger WHERE season_id = $1",
          [season2026Id]
        )
      ).rows[0]?.cnt
    );
    expect(oldLedgerCountAfter).toBe(oldLedgerCount);

    // Organization profile for TEAM University in Season 2027 now lists Season 2026 in pastSeasons
    const profile2027Resp = await getOrganizationRoute(
      new Request("http://localhost/api/organizations/team-uni"),
      { params: Promise.resolve({ slug: "team-uni" }) }
    );
    const profile2027 = (await profile2027Resp.json()) as {
      season: { id: string };
      pastSeasons: { seasonId: string; awardsCount: number }[];
    };
    expect(profile2027.season.id).toBe(nextSeasonId);
    expect(profile2027.pastSeasons).toHaveLength(1);
    expect(profile2027.pastSeasons[0]?.seasonId).toBe(season2026Id);
    expect(profile2027.pastSeasons[0]?.awardsCount).toBeGreaterThanOrEqual(2);

    // Seasons endpoint lists Season 2027 (active) + Season 2026 (archived with preserved leader)
    const seasonsAfterResp = await getSeasonsRoute();
    const seasonsAfter = (await seasonsAfterResp.json()) as {
      seasons: {
        id: string;
        isActive: boolean;
        leader: { organizationId: string } | null;
      }[];
    };
    expect(seasonsAfter.seasons).toHaveLength(2);
    expect(seasonsAfter.seasons[0]).toMatchObject({
      id: nextSeasonId,
      isActive: true,
    });
    expect(seasonsAfter.seasons[1]).toMatchObject({
      id: season2026Id,
      isActive: false,
      leader: { organizationId: season2026LeaderBeforeReset },
    });
  });
});
