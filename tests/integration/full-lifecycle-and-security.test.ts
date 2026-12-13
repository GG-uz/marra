import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query, withTransaction } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import {
  assertBankScope,
  assertTournamentManager,
  AuthorizationError,
} from "@/lib/auth/session";
import {
  completeTournamentTx,
  confirmMatchResultTx,
  reviewBankApplicationTx,
  updateManualTiebreakTx,
} from "@/lib/db/tournament-ops";
import { getBankRankings, getTournamentDetail } from "@/lib/db/queries";
import type { SessionUser } from "@/types/domain";

describe("PostgreSQL Integration — Full Tournament Lifecycle & Security Isolation", () => {
  let adminActor: SessionUser;
  let organizerA: SessionUser;
  let organizerB: SessionUser;
  let bankAManager: SessionUser;
  let bankBManager: SessionUser;
  let footballId: string;
  let seasonId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("starts clean with zero fictional banks, teams, or tournaments after migration", async () => {
    const [banks, tournaments, roles, sports] = await Promise.all([
      query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM organizations"),
      query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM tournaments"),
      query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM roles"),
      query<{ cnt: string }>("SELECT COUNT(*)::text AS cnt FROM disciplines"),
    ]);

    expect(Number(banks.rows[0]?.cnt)).toBe(0);
    expect(Number(tournaments.rows[0]?.cnt)).toBe(0);
    expect(Number(roles.rows[0]?.cnt)).toBe(4);
    expect(Number(sports.rows[0]?.cnt)).toBeGreaterThanOrEqual(6);

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    footballId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;

    const passHash = hashPassword("Integration2026!");
    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('admin@test.example', $1, 'Test Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const orgAId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org-a@test.example', $1, 'Org A', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const orgBId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org-b@test.example', $1, 'Org B', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Season 2026', 'season-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    adminActor = {
      id: adminId,
      email: "admin@test.example",
      fullName: "Test Admin",
      role: "SUPER_ADMIN",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerA = {
      id: orgAId,
      email: "org-a@test.example",
      fullName: "Org A",
      role: "ORGANIZER",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerB = {
      id: orgBId,
      email: "org-b@test.example",
      fullName: "Org B",
      role: "ORGANIZER",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
  });

  it("verifies two banks, isolates tenant scope at app + PostgreSQL RLS layer, runs full tournament to champion & rankings", async () => {
    const passHash = hashPassword("BankRep2026!");

    // 1. Submit & approve two bank applications
    const appAId = (
      await query<{ id: string }>(
        `INSERT INTO organization_applications (
           bank_name, short_name, bank_slug, city, applicant_name,
           applicant_email, applicant_phone, applicant_title, password_hash, status, email_confirmed_at
         ) VALUES (
           'Tashkent Alpha Bank', 'TAB', 'tashkent-alpha-bank', 'Tashkent', 'Rep Alpha',
           'alpha@test.example', '+998711111111', 'Sports Lead', $1, 'PENDING', NOW()
         ) RETURNING id`,
        [passHash]
      )
    ).rows[0]!.id;

    const appBId = (
      await query<{ id: string }>(
        `INSERT INTO organization_applications (
           bank_name, short_name, bank_slug, city, applicant_name,
           applicant_email, applicant_phone, applicant_title, password_hash, status, email_confirmed_at
         ) VALUES (
           'Samarkand Beta Bank', 'SBB', 'samarkand-beta-bank', 'Samarkand', 'Rep Beta',
           'beta@test.example', '+998712222222', 'Sports Lead', $1, 'PENDING', NOW()
         ) RETURNING id`,
        [passHash]
      )
    ).rows[0]!.id;

    const approvedA = await reviewBankApplicationTx({
      applicationId: appAId,
      decision: "APPROVED",
      reviewNotes: "Verified",
      actor: adminActor,
    });
    const approvedB = await reviewBankApplicationTx({
      applicationId: appBId,
      decision: "APPROVED",
      reviewNotes: "Verified",
      actor: adminActor,
    });

    expect(approvedA.status).toBe("APPROVED");
    expect(approvedB.status).toBe("APPROVED");

    bankAManager = {
      id: approvedA.userId!,
      email: "alpha@test.example",
      fullName: "Rep Alpha",
      role: "ORG_MANAGER",
      organizationId: approvedA.bankId!,
      bankId: approvedA.bankId!,
      bankName: "Tashkent Alpha Bank",
      bankSlug: "tashkent-alpha-bank",
      bankStatus: "VERIFIED",
    };
    bankBManager = {
      id: approvedB.userId!,
      email: "beta@test.example",
      fullName: "Rep Beta",
      role: "ORG_MANAGER",
      organizationId: approvedB.bankId!,
      bankId: approvedB.bankId!,
      bankName: "Samarkand Beta Bank",
      bankSlug: "samarkand-beta-bank",
      bankStatus: "VERIFIED",
    };

    // 2. App-level cross-bank tenant isolation
    expect(() => assertBankScope(bankAManager, bankAManager.bankId!)).not.toThrow();
    expect(() => assertBankScope(bankAManager, bankBManager.bankId!)).toThrow(
      AuthorizationError
    );

    // 3. Create teams for Bank A and Bank B
    const teamAId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Alpha FC', 'ALP', $3) RETURNING id`,
        [bankAManager.bankId, footballId, bankAManager.id]
      )
    ).rows[0]!.id;

    const teamA2Id = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Alpha Reserves', 'ALR', $3) RETURNING id`,
        [bankAManager.bankId, footballId, bankAManager.id]
      )
    ).rows[0]!.id;

    const teamBId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Beta United', 'BET', $3) RETURNING id`,
        [bankBManager.bankId, footballId, bankBManager.id]
      )
    ).rows[0]!.id;

    // 4. Database-level PostgreSQL Row-Level Security enforcement check
    await withTransaction(async (tx) => {
      await tx.exec(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_rls_tester') THEN
            CREATE ROLE bsl_rls_tester LOGIN NOSUPERUSER NOBYPASSRLS;
          END IF;
        END $$;
        GRANT USAGE ON SCHEMA public TO bsl_rls_tester;
        GRANT SELECT, UPDATE ON TABLE teams TO bsl_rls_tester;
        GRANT EXECUTE ON FUNCTION public.bsl_current_role(), public.bsl_current_organization_id(), public.bsl_is_verified_organization(UUID) TO bsl_rls_tester;
      `);
    });

    const rlsBlockedUpdateCount = await withTransaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE bsl_rls_tester;");
      await tx.query("SELECT set_config('app.current_role', 'ORG_MANAGER', true)");
      await tx.query("SELECT set_config('app.current_organization_id', $1, true)", [
        bankAManager.bankId,
      ]);
      // Bank A tries to mutate Bank B's team directly in SQL — RLS must block (0 rows updated)
      const res = await tx.query(
        "UPDATE teams SET name = 'Hacked' WHERE id = $1 RETURNING id",
        [teamBId]
      );
      return res.rows.length;
    });
    expect(rlsBlockedUpdateCount).toBe(0);

    // 5. Organizer A creates tournament; Organizer B must NOT have permission to manage it
    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug, format, status, max_teams, min_roster_size, max_roster_size
         ) VALUES (
           $1, $2, $3, 'Pilot Cup 2026', 'pilot-cup-2026', 'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN', 8, 1, 22
         ) RETURNING id`,
        [seasonId, footballId, organizerA.id]
      )
    ).rows[0]!.id;

    expect(() => assertTournamentManager(organizerB, organizerA.id)).toThrow(
      AuthorizationError
    );

    // 6. Bank A & Bank B apply; duplicate second team from Bank A blocked by DB partial unique index!
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
       VALUES ($1, $2, $3, $4, 'APPROVED'), ($1, $5, $6, $7, 'APPROVED')`,
      [
        trnId,
        teamAId,
        bankAManager.bankId,
        bankAManager.id,
        teamBId,
        bankBManager.bankId,
        bankBManager.id,
      ]
    );

    await expect(
      query(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING')`,
        [trnId, teamA2Id, bankAManager.bankId, bankAManager.id]
      )
    ).rejects.toThrow();

    // 7. Create group, group match, and final match
    const groupId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
         VALUES ($1, 'A', 'Group A', 2, 1) RETURNING id`,
        [trnId]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3), ($1, $2, $4)`,
      [trnId, groupId, teamAId, teamBId]
    );

    const groupMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, group_id, stage, round_name, match_number, home_team_id, away_team_id, status
         ) VALUES ($1, $2, $3, $4, 'GROUP', 'Round 1', 1, $5, $6, 'SCHEDULED') RETURNING id`,
        [trnId, footballId, seasonId, groupId, teamAId, teamBId]
      )
    ).rows[0]!.id;

    const finalMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status
         ) VALUES ($1, $2, $3, 'FINAL', 'Final', 2, NULL, $4, 'SCHEDULED') RETURNING id`,
        [trnId, footballId, seasonId, teamBId]
      )
    ).rows[0]!.id;

    // Confirm group match -> standings update automatically
    await confirmMatchResultTx({
      matchId: groupMatchId,
      homeScore: 2,
      awayScore: 1,
      actor: organizerA,
    });

    // Reject penalty shootout on group stage match
    await expect(
      confirmMatchResultTx({
        matchId: groupMatchId,
        homeScore: 1,
        awayScore: 1,
        homePenalties: 4,
        awayPenalties: 3,
        actor: organizerA,
      })
    ).rejects.toThrow(/knockout stage/i);

    // Amend group match result (2:1 -> 3:0): standings must recompute cleanly without double counting
    await confirmMatchResultTx({
      matchId: groupMatchId,
      homeScore: 3,
      awayScore: 0,
      actor: organizerA,
    });
    const amendedGroupDetail = await getTournamentDetail(trnId);
    const alphaStanding = amendedGroupDetail?.groups[0]?.standings.find(
      (s) => s.teamId === teamAId
    );
    expect(alphaStanding?.played).toBe(1);
    expect(alphaStanding?.goalsFor).toBe(3);
    expect(alphaStanding?.goalsAgainst).toBe(0);
    expect(alphaStanding?.goalDifference).toBe(3);
    expect(alphaStanding?.points).toBe(3);

    // Create a third team (Team C) for Semifinal -> Final HOME slot so amending SF winner cleanly swaps Final HOME before Final starts
    const bankCId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Bukhara Gamma Bank', 'BGB', 'bukhara-gamma-bank', 'Bukhara', 'VERIFIED', NOW(), $1)
         RETURNING id`,
        [adminActor.id]
      )
    ).rows[0]!.id;
    const teamCId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Gamma FC', 'GAM', $3) RETURNING id`,
        [bankCId, footballId, adminActor.id]
      )
    ).rows[0]!.id;
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
       VALUES ($1, $2, $3, $4, 'APPROVED')`,
      [trnId, teamCId, bankCId, adminActor.id]
    );

    const sfMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, round_name, match_number,
           home_team_id, away_team_id, status, next_match_id, next_match_slot
         ) VALUES ($1, $2, $3, 'SEMIFINAL', 'SF 1', 10, $4, $5, 'SCHEDULED', $6, 'HOME')
         RETURNING id`,
        [trnId, footballId, seasonId, teamAId, teamCId, finalMatchId]
      )
    ).rows[0]!.id;

    // Confirm SF (Team A wins -> placed in Final HOME), then safely amend SF winner BEFORE Final starts (Team C replaces Team A in Final HOME)
    await confirmMatchResultTx({
      matchId: sfMatchId,
      homeScore: 2,
      awayScore: 0,
      actor: organizerA,
    });
    await confirmMatchResultTx({
      matchId: sfMatchId,
      homeScore: 1,
      awayScore: 2,
      actor: organizerA,
    });
    const finalSlotAfterAmend = await query<{ home_team_id: string | null }>(
      "SELECT home_team_id FROM matches WHERE id = $1",
      [finalMatchId]
    );
    expect(finalSlotAfterAmend.rows[0]?.home_team_id).toBe(teamCId);

    // Restore Team A in Final HOME slot before confirming Final
    await confirmMatchResultTx({
      matchId: sfMatchId,
      homeScore: 2,
      awayScore: 1,
      actor: organizerA,
    });

    // Unauthorized organizer B cannot confirm final
    await expect(
      confirmMatchResultTx({
        matchId: finalMatchId,
        homeScore: 0,
        awayScore: 3,
        actor: organizerB,
      })
    ).rejects.toThrow(AuthorizationError);

    // Confirm final on penalties -> Beta United wins!
    await confirmMatchResultTx({
      matchId: finalMatchId,
      homeScore: 1,
      awayScore: 1,
      homePenalties: 3,
      awayPenalties: 4,
      actor: organizerA,
    });

    // CRITICAL: Amending SF winner AFTER Final is already FINISHED must be BLOCKED (409)
    await expect(
      confirmMatchResultTx({
        matchId: sfMatchId,
        homeScore: 0,
        awayScore: 3,
        actor: organizerA,
      })
    ).rejects.toThrow(/downstream match has already started or finished/i);

    // Complete tournament -> immutable ranking awards (Beta 100 pts, Alpha 70 pts, Gamma 50 pts)
    const completed = await completeTournamentTx({
      tournamentId: trnId,
      actor: organizerA,
    });
    expect(completed.championTeamId).toBe(teamBId);
    expect(completed.awards).toHaveLength(3);

    // Amending results OR tie-breakers AFTER tournament completion must be BLOCKED (409)
    await expect(
      confirmMatchResultTx({
        matchId: finalMatchId,
        homeScore: 5,
        awayScore: 0,
        actor: organizerA,
      })
    ).rejects.toThrow(/completed or cancelled tournament/i);
    await expect(
      updateManualTiebreakTx({
        tournamentId: trnId,
        groupId,
        orderedTeamIds: [teamBId, teamAId],
        actor: organizerA,
      })
    ).rejects.toThrow(/closed tournament/i);

    // Repeated completion prevented (409)
    await expect(
      completeTournamentTx({ tournamentId: trnId, actor: organizerA })
    ).rejects.toThrow(/already officially completed/i);

    // Verify public tournament view, bank rankings, and audit logs
    const detail = await getTournamentDetail(trnId);
    expect(detail?.tournament.status).toBe("COMPLETED");
    expect(detail?.tournament.championTeamId).toBe(teamBId);
    expect(detail?.groups[0]?.standings[0]?.teamId).toBe(teamAId);
    expect(detail?.groups[0]?.standings[0]?.points).toBe(3);

    const { rankings } = await getBankRankings({ seasonSlug: "season-2026" });
    expect(rankings[0]?.bankId).toBe(bankBManager.bankId);
    expect(rankings[0]?.totalPoints).toBe(300);
    expect(rankings[1]?.bankId).toBe(bankAManager.bankId);
    expect(rankings[1]?.totalPoints).toBe(200);

    const audits = await query<{ action: string }>(
      "SELECT action FROM audit_logs ORDER BY created_at ASC"
    );
    const actions = audits.rows.map((r) => r.action);
    expect(actions).toContain("BANK_APPLICATION_APPROVED");
    expect(actions).toContain("MATCH_RESULT_CONFIRMED");
    expect(actions).toContain("MATCH_RESULT_AMENDED");
    expect(actions).toContain("TOURNAMENT_COMPLETED_AND_RANKED");

    // 9. Mission 11 edge cases: duplicate PENDING bank application blocked by unique partial index,
    // cancelled match result confirmation blocked, stale knockout penalties cleared on regulation amendment,
    // and completing a league with 0 confirmed finished matches blocked.
    await query(
      `INSERT INTO organization_applications (
         bank_name, short_name, bank_slug, city, applicant_name, applicant_email,
         applicant_phone, applicant_title, password_hash, status
       ) VALUES (
         'Delta Bank', 'DLT', 'delta-bank', 'Tashkent', 'Delta Lead', 'dup.pending@delta.example',
         '+998711111111', 'Lead', $1, 'PENDING'
       )`,
      [hashPassword("Password2026!")]
    );
    await expect(
      query(
        `INSERT INTO organization_applications (
           bank_name, short_name, bank_slug, city, applicant_name, applicant_email,
           applicant_phone, applicant_title, password_hash, status
         ) VALUES (
           'Delta Bank Duplicate', 'DLT2', 'delta-bank-2', 'Tashkent', 'Delta Lead', 'DUP.PENDING@delta.example',
           '+998711111112', 'Lead', $1, 'PENDING'
         )`,
        [hashPassword("Password2026!")]
      )
    ).rejects.toThrow(/bank_applications_pending_email_unique_idx|unique/i);

    const edgeTrnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug, format, status, max_teams, min_roster_size, max_roster_size
         ) VALUES (
           $1, $2, $3, 'Edge Case Cup', 'edge-case-cup', 'LEAGUE', 'ACTIVE', 4, 1, 22
         ) RETURNING id`,
        [seasonId, footballId, organizerA.id]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
       VALUES ($1, $2, $3, $4, 'APPROVED'), ($1, $5, $6, $7, 'APPROVED')`,
      [edgeTrnId, teamAId, bankAManager.bankId, bankAManager.id, teamBId, bankBManager.bankId, bankBManager.id]
    );

    const cancelledMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status
         ) VALUES ($1, $2, $3, 'FINAL', 'Cancelled Match', 1, $4, $5, 'CANCELLED') RETURNING id`,
        [edgeTrnId, footballId, seasonId, teamAId, teamBId]
      )
    ).rows[0]!.id;

    await expect(
      confirmMatchResultTx({
        matchId: cancelledMatchId,
        homeScore: 1,
        awayScore: 0,
        actor: organizerA,
      })
    ).rejects.toThrow(/cancelled match/i);

    await expect(
      completeTournamentTx({
        tournamentId: edgeTrnId,
        actor: organizerA,
      })
    ).rejects.toThrow(/at least one confirmed finished match/i);

    // Reschedule match -> confirm penalty draw -> amend to regulation win -> penalties MUST clear to NULL
    await query("UPDATE matches SET status = 'SCHEDULED' WHERE id = $1", [cancelledMatchId]);
    await confirmMatchResultTx({
      matchId: cancelledMatchId,
      homeScore: 1,
      awayScore: 1,
      homePenalties: 5,
      awayPenalties: 4,
      actor: organizerA,
    });
    await confirmMatchResultTx({
      matchId: cancelledMatchId,
      homeScore: 2,
      awayScore: 1,
      homePenalties: 5,
      awayPenalties: 4,
      actor: organizerA,
    });
    const amendedKnockout = await query<{
      home_score: number;
      away_score: number;
      home_penalties: number | null;
      away_penalties: number | null;
    }>(
      "SELECT home_score, away_score, home_penalties, away_penalties FROM matches WHERE id = $1",
      [cancelledMatchId]
    );
    expect(amendedKnockout.rows[0]?.home_score).toBe(2);
    expect(amendedKnockout.rows[0]?.away_score).toBe(1);
    expect(amendedKnockout.rows[0]?.home_penalties).toBeNull();
    expect(amendedKnockout.rows[0]?.away_penalties).toBeNull();
  });
});
