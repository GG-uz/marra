import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closeDb,
  ensureDbReady,
  query,
  withTenantTransaction,
  type TenantActor,
} from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";

describe("Bank Manager UX — Safe Player Edit/Archive & Pending Entry Withdrawal (under bsl_app_runtime RLS)", () => {
  let bankAManager: TenantActor;
  let bankBManager: TenantActor;
  let organizerActor: TenantActor;
  let teamAId: string;
  let playerAId: string;
  let tournamentOpenId: string;
  let tournamentCompletedId: string;
  let matchEventId: string;
  let historicalRosterId: string;
  let pendingEntryId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    const footballId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;
    const passHash = hashPassword("BankManagerUX2026!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('ux-admin@test.example', $1, 'UX Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('ux-org@test.example', $1, 'UX Org', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const bankAId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('UX Bank A', 'UXA', 'ux-bank-a', 'Tashkent', 'VERIFIED', NOW(), $1) RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    const bankBId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('UX Bank B', 'UXB', 'ux-bank-b', 'Tashkent', 'VERIFIED', NOW(), $1) RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    const mgrAId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('ux-mgr-a@test.example', $1, 'UX Manager A', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), bankAId]
      )
    ).rows[0]!.id;

    const mgrBId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('ux-mgr-b@test.example', $1, 'UX Manager B', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), bankBId]
      )
    ).rows[0]!.id;

    bankAManager = { id: mgrAId, role: "ORG_MANAGER", bankId: bankAId };
    bankBManager = { id: mgrBId, role: "ORG_MANAGER", bankId: bankBId };
    organizerActor = { id: orgId, role: "ORGANIZER", bankId: null };

    teamAId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'UX Alpha FC', 'UXA', $3) RETURNING id`,
        [bankAId, footballId, mgrAId]
      )
    ).rows[0]!.id;

    const teamBId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'UX Beta FC', 'UXB', $3) RETURNING id`,
        [bankBId, footballId, mgrBId]
      )
    ).rows[0]!.id;

    playerAId = (
      await query<{ id: string }>(
        `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
         VALUES ($1, $2, 'Aziz Original', 'MIDFIELDER', 8, 1995) RETURNING id`,
        [bankAId, teamAId]
      )
    ).rows[0]!.id;

    const seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('UX Season 2026', 'ux-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;

    tournamentCompletedId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Past Cup', 'past-cup', 'KNOCKOUT', 'COMPLETED') RETURNING id`,
        [seasonId, footballId, orgId]
      )
    ).rows[0]!.id;

    tournamentOpenId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Open Cup', 'open-cup', 'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN') RETURNING id`,
        [seasonId, footballId, orgId]
      )
    ).rows[0]!.id;

    // Active squad row + frozen historical tournament snapshot + historical goal event
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
       VALUES ($1, $2, NULL, 8, 'MIDFIELDER', 'ACTIVE')`,
      [teamAId, playerAId]
    );
    historicalRosterId = (
      await query<{ id: string }>(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, $3, 8, 'MIDFIELDER', 'ACTIVE') RETURNING id`,
        [teamAId, playerAId, tournamentCompletedId]
      )
    ).rows[0]!.id;

    const pastMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status, home_score, away_score, winner_team_id, result_confirmed_at)
         VALUES ($1, $2, $3, 'FINAL', 'Final', 1, $4, $5, 'FINISHED', 1, 0, $4, NOW()) RETURNING id`,
        [tournamentCompletedId, footballId, seasonId, teamAId, teamBId]
      )
    ).rows[0]!.id;

    matchEventId = (
      await query<{ id: string }>(
        `INSERT INTO match_events (match_id, team_id, player_id, event_type, minute)
         VALUES ($1, $2, $3, 'GOAL', 22) RETURNING id`,
        [pastMatchId, teamAId, playerAId]
      )
    ).rows[0]!.id;

    pendingEntryId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING') RETURNING id`,
        [tournamentOpenId, teamAId, bankAId, mgrAId]
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await closeDb();
  });

  it("updates player and active squad while keeping historical tournament roster immutable, and blocks cross-bank edit", async () => {
    // Bank B cannot see or edit Bank A's player under bsl_app_runtime RLS
    const crossBankCount = await withTenantTransaction(bankBManager, async (tx) => {
      const res = await tx.query(
        "UPDATE players SET full_name = 'Hijacked' WHERE id = $1",
        [playerAId]
      );
      return res.rowCount;
    });
    expect(crossBankCount).toBe(0);

    // Bank A edits own player -> updates players + active team_rosters ONLY
    await withTenantTransaction(bankAManager, async (tx) => {
      await tx.query(
        `UPDATE players SET full_name = 'Aziz Updated', position = 'FORWARD', jersey_number = 11, birth_year = 1996 WHERE id = $1`,
        [playerAId]
      );
      await tx.query(
        `UPDATE team_rosters SET position = 'FORWARD', jersey_number = 11
         WHERE player_id = $1 AND tournament_id IS NULL AND status = 'ACTIVE'`,
        [playerAId]
      );
    });

    // Active squad updated, historical snapshot completely untouched (jersey 8, MIDFIELDER)
    const rosters = await query<{
      id: string;
      tournament_id: string | null;
      jersey_number: number;
      position: string;
      status: string;
    }>("SELECT id, tournament_id, jersey_number, position, status FROM team_rosters WHERE player_id = $1", [
      playerAId,
    ]);
    const active = rosters.rows.find((r) => r.tournament_id === null)!;
    const hist = rosters.rows.find((r) => r.id === historicalRosterId)!;
    expect(active.jersey_number).toBe(11);
    expect(active.position).toBe("FORWARD");
    expect(hist.jersey_number).toBe(8);
    expect(hist.position).toBe("MIDFIELDER");
    expect(hist.status).toBe("ACTIVE");
  });

  it("soft-archives player while preserving historical tournament roster and match_events intact", async () => {
    await withTenantTransaction(bankAManager, async (tx) => {
      await tx.query("UPDATE players SET is_active = FALSE WHERE id = $1", [
        playerAId,
      ]);
      await tx.query(
        `UPDATE team_rosters SET status = 'LEFT', left_at = NOW()
         WHERE player_id = $1 AND tournament_id IS NULL AND status = 'ACTIVE'`,
        [playerAId]
      );
    });

    const playerRow = await query<{ is_active: boolean }>(
      "SELECT is_active FROM players WHERE id = $1",
      [playerAId]
    );
    expect(playerRow.rows[0]?.is_active).toBe(false);

    // Historical roster and goal event MUST still exist and reference the player
    const histRoster = await query<{ status: string }>(
      "SELECT status FROM team_rosters WHERE id = $1",
      [historicalRosterId]
    );
    expect(histRoster.rows[0]?.status).toBe("ACTIVE");

    const goalEvent = await query<{ player_id: string; event_type: string }>(
      "SELECT player_id, event_type FROM match_events WHERE id = $1",
      [matchEventId]
    );
    expect(goalEvent.rows[0]).toEqual({
      player_id: playerAId,
      event_type: "GOAL",
    });
  });

  it("allows withdrawing PENDING entry, re-submitting WITHDRAWN -> PENDING, and blocks withdrawing APPROVED entries", async () => {
    // 1. Bank B cannot withdraw Bank A's PENDING entry
    const crossWithdraw = await withTenantTransaction(bankBManager, async (tx) => {
      const res = await tx.query(
        "UPDATE tournament_entries SET status = 'WITHDRAWN' WHERE id = $1 AND status = 'PENDING'",
        [pendingEntryId]
      );
      return res.rowCount;
    });
    expect(crossWithdraw).toBe(0);

    // 2. Bank A withdraws PENDING entry -> status becomes WITHDRAWN
    const withdrawn = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query<{ status: string }>(
        "UPDATE tournament_entries SET status = 'WITHDRAWN' WHERE id = $1 AND status = 'PENDING' RETURNING status",
        [pendingEntryId]
      );
      return res.rows[0]?.status;
    });
    expect(withdrawn).toBe("WITHDRAWN");

    // 3. Bank A re-submits WITHDRAWN -> PENDING while registration is open
    const resubmitted = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query<{ status: string }>(
        "UPDATE tournament_entries SET status = 'PENDING' WHERE id = $1 AND status = 'WITHDRAWN' RETURNING status",
        [pendingEntryId]
      );
      return res.rows[0]?.status;
    });
    expect(resubmitted).toBe("PENDING");

    // 4. Organizer approves the entry
    await withTenantTransaction(organizerActor, async (tx) => {
      const res = await tx.query(
        "UPDATE tournament_entries SET status = 'APPROVED' WHERE id = $1",
        [pendingEntryId]
      );
      expect(res.rowCount).toBe(1);
    });

    // 5. Once APPROVED, Bank A CANNOT withdraw it (blocked by PostgreSQL RLS USING clause too!)
    const afterApprovalAttempt = await withTenantTransaction(
      bankAManager,
      async (tx) => {
        const res = await tx.query(
          "UPDATE tournament_entries SET status = 'WITHDRAWN' WHERE id = $1",
          [pendingEntryId]
        );
        return res.rowCount;
      }
    );
    expect(afterApprovalAttempt).toBe(0);
  });
});
