import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closeDb,
  ensureDbReady,
  query,
  withAuthSystemTransaction,
  withTenantTransaction,
  type TenantActor,
} from "@/lib/db/client";
import { hashPassword, hashToken } from "@/lib/auth/password";

describe("PostgreSQL Restricted-Role RLS Isolation (bsl_app_runtime — NOSUPERUSER NOBYPASSRLS)", () => {
  let adminActor: TenantActor;
  let organizerA: TenantActor;
  let organizerB: TenantActor;
  let bankAManager: TenantActor;
  let bankBManager: TenantActor;
  let suspendedBankId: string;
  let bankATeamId: string;
  let bankBTeamId: string;
  let bankAPlayerId: string;
  let bankBPlayerId: string;
  let tournamentAId: string;
  let tournamentBId: string;
  let bankAPendingEntryId: string;
  let bankBPendingEntryId: string;
  let historicalRosterId: string;
  let auditLogId: string;
  let footballId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    // Seed fixtures with migration-level setup connection; all assertions below execute strictly under bsl_app_runtime
    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    footballId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;

    const passHash = hashPassword("RestrictedRole2026!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('rls-admin@test.example', $1, 'RLS Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const orgAId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('rls-org-a@test.example', $1, 'RLS Org A', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const orgBId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('rls-org-b@test.example', $1, 'RLS Org B', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const bankAId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Bank Alpha RLS', 'ALPHA', 'bank-alpha-rls', 'Tashkent', 'VERIFIED', NOW(), $1) RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    const bankBId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Bank Beta RLS', 'BETA', 'bank-beta-rls', 'Samarkand', 'VERIFIED', NOW(), $1) RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    suspendedBankId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status)
         VALUES ('Bank Suspended RLS', 'SUSP', 'bank-suspended-rls', 'Bukhara', 'SUSPENDED') RETURNING id`
      )
    ).rows[0]!.id;

    const bankAUserId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr-a@test.example', $1, 'Manager A', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), bankAId]
      )
    ).rows[0]!.id;

    const bankBUserId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr-b@test.example', $1, 'Manager B', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), bankBId]
      )
    ).rows[0]!.id;

    adminActor = { id: adminId, role: "SUPER_ADMIN", bankId: null };
    organizerA = { id: orgAId, role: "ORGANIZER", bankId: null };
    organizerB = { id: orgBId, role: "ORGANIZER", bankId: null };
    bankAManager = { id: bankAUserId, role: "ORG_MANAGER", bankId: bankAId };
    bankBManager = { id: bankBUserId, role: "ORG_MANAGER", bankId: bankBId };

    bankATeamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Alpha FC', 'ALP', $3) RETURNING id`,
        [bankAId, footballId, bankAUserId]
      )
    ).rows[0]!.id;

    bankBTeamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Beta FC', 'BET', $3) RETURNING id`,
        [bankBId, footballId, bankBUserId]
      )
    ).rows[0]!.id;

    bankAPlayerId = (
      await query<{ id: string }>(
        `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
         VALUES ($1, $2, 'Alpha Player Private', 'FORWARD', 9, 1995) RETURNING id`,
        [bankAId, bankATeamId]
      )
    ).rows[0]!.id;

    bankBPlayerId = (
      await query<{ id: string }>(
        `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
         VALUES ($1, $2, 'Beta Player Private', 'MIDFIELDER', 10, 1994) RETURNING id`,
        [bankBId, bankBTeamId]
      )
    ).rows[0]!.id;

    const seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('RLS Season 2026', 'rls-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;

    tournamentAId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Org A Cup', 'org-a-cup', 'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN') RETURNING id`,
        [seasonId, footballId, orgAId]
      )
    ).rows[0]!.id;

    tournamentBId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Org B Cup', 'org-b-cup', 'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN') RETURNING id`,
        [seasonId, footballId, orgBId]
      )
    ).rows[0]!.id;

    // Active + historical tournament rosters
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
       VALUES ($1, $2, NULL, 9, 'FORWARD', 'ACTIVE'),
              ($3, $4, NULL, 10, 'MIDFIELDER', 'ACTIVE')`,
      [bankATeamId, bankAPlayerId, bankBTeamId, bankBPlayerId]
    );
    historicalRosterId = (
      await query<{ id: string }>(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, $3, 9, 'FORWARD', 'ACTIVE') RETURNING id`,
        [bankATeamId, bankAPlayerId, tournamentAId]
      )
    ).rows[0]!.id;

    // Pending entries for Bank A (in Org A cup) and Bank B (in Org B cup & Org A cup)
    bankAPendingEntryId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING') RETURNING id`,
        [tournamentAId, bankATeamId, bankAId, bankAUserId]
      )
    ).rows[0]!.id;

    bankBPendingEntryId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING') RETURNING id`,
        [tournamentBId, bankBTeamId, bankBId, bankBUserId]
      )
    ).rows[0]!.id;

    // Seed sensitive governance rows (invitation, reset token, audit log)
    await query(
      `INSERT INTO invitations (email, full_name, role_id, organization_id, token_hash, invited_by, expires_at)
       VALUES ('secret-invite@test.example', 'Secret Invite', $1, $2, $3, $4, NOW() + INTERVAL '2 days')`,
      [roleMap.get("ORG_MANAGER"), bankBId, hashToken("secret-invite-token"), adminId]
    );

    await query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
      [bankBUserId, hashToken("secret-reset-token")]
    );

    auditLogId = (
      await query<{ id: string }>(
        `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id)
         VALUES ($1, 'SUPER_ADMIN', 'SEED_SECURITY_CHECK', 'system', $2) RETURNING id`,
        [adminId, adminId]
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await closeDb();
  });

  it("executes tenant transactions strictly as bsl_app_runtime with NOSUPERUSER and NOBYPASSRLS", async () => {
    const check = await withTenantTransaction(bankAManager, async (tx) => {
      const who = await tx.query<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(
        `SELECT current_user, r.rolsuper, r.rolbypassrls
         FROM pg_roles r
         WHERE r.rolname = current_user`
      );
      return who.rows[0]!;
    });

    expect(check.current_user).toBe("bsl_app_runtime");
    expect(check.rolsuper).toBe(false);
    expect(check.rolbypassrls).toBe(false);
  });

  it("blocks Bank A from reading Bank B private players, rosters, pending entries, or suspended banks", async () => {
    const result = await withTenantTransaction(bankAManager, async (tx) => {
      const players = await tx.query<{ id: string; organization_id: string }>(
        "SELECT id, organization_id FROM players"
      );
      const rosters = await tx.query<{ team_id: string }>(
        "SELECT team_id FROM team_rosters"
      );
      const entries = await tx.query<{ id: string; organization_id: string }>(
        "SELECT id, organization_id FROM tournament_entries"
      );
      const suspended = await tx.query<{ id: string }>(
        "SELECT id FROM organizations WHERE id = $1",
        [suspendedBankId]
      );
      return {
        players: players.rows,
        rosters: rosters.rows,
        entries: entries.rows,
        suspended: suspended.rows,
      };
    });

    expect(result.players.map((p) => p.id)).toEqual([bankAPlayerId]);
    expect(result.players.some((p) => p.id === bankBPlayerId)).toBe(false);
    expect(result.rosters.every((r) => r.team_id === bankATeamId)).toBe(true);
    expect(result.entries.map((e) => e.id)).toEqual([bankAPendingEntryId]);
    expect(result.entries.some((e) => e.id === bankBPendingEntryId)).toBe(false);
    expect(result.suspended).toHaveLength(0);
  });

  it("blocks Bank A from mutating Bank B teams, players, bank profile, or frozen historical rosters", async () => {
    // 1. Cannot update Bank B profile
    const bankUpdateCount = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query(
        "UPDATE organizations SET city = 'Hacked' WHERE id = $1",
        [bankBManager.bankId]
      );
      return res.rowCount;
    });
    expect(bankUpdateCount).toBe(0);

    // 2. Cannot insert a team under Bank B (RLS WITH CHECK rejects)
    await expect(
      withTenantTransaction(bankAManager, (tx) =>
        tx.query(
          `INSERT INTO teams (organization_id, discipline_id, name, short_code)
           VALUES ($1, $2, 'Spoofed Team', 'SPF')`,
          [bankBManager.bankId, footballId]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // 3. Cannot insert a player under Bank B
    await expect(
      withTenantTransaction(bankAManager, (tx) =>
        tx.query(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position)
           VALUES ($1, $2, 'Spoofed Player', 'FORWARD')`,
          [bankBManager.bankId, bankBTeamId]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // 4. Cannot update Bank B player
    const playerUpdateCount = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query(
        "UPDATE players SET full_name = 'Tampered' WHERE id = $1",
        [bankBPlayerId]
      );
      return res.rowCount;
    });
    expect(playerUpdateCount).toBe(0);

    // 5. Cannot mutate or delete frozen historical tournament roster row (tournament_id IS NOT NULL, non-open/approved)
    const histUpdateCount = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query(
        "UPDATE team_rosters SET status = 'LEFT' WHERE id = $1",
        [historicalRosterId]
      );
      return res.rowCount;
    });
    expect(histUpdateCount).toBe(0);

    const histDeleteCount = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query("DELETE FROM team_rosters WHERE id = $1", [
        historicalRosterId,
      ]);
      return res.rowCount;
    });
    expect(histDeleteCount).toBe(0);
  });

  it("prevents Bank A from self-approving its own tournament entry while allowing PENDING -> WITHDRAWN", async () => {
    // Cannot INSERT directly as APPROVED
    await expect(
      withTenantTransaction(bankAManager, (tx) =>
        tx.query(
          `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
           VALUES ($1, $2, $3, $4, 'APPROVED')`,
          [tournamentBId, bankATeamId, bankAManager.bankId, bankAManager.id]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // Cannot UPDATE own PENDING entry to APPROVED
    await expect(
      withTenantTransaction(bankAManager, (tx) =>
        tx.query(
          "UPDATE tournament_entries SET status = 'APPROVED' WHERE id = $1",
          [bankAPendingEntryId]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // CAN withdraw own PENDING entry (PENDING -> WITHDRAWN)
    const withdrawnCount = await withTenantTransaction(bankAManager, async (tx) => {
      const res = await tx.query(
        "UPDATE tournament_entries SET status = 'WITHDRAWN' WHERE id = $1",
        [bankAPendingEntryId]
      );
      return res.rowCount;
    });
    expect(withdrawnCount).toBe(1);
  });

  it("scopes Organizer A strictly to assigned tournaments and isolates Organizer B tournaments/entries", async () => {
    const orgAEntries = await withTenantTransaction(organizerA, async (tx) => {
      const res = await tx.query<{ id: string }>(
        "SELECT id FROM tournament_entries"
      );
      return res.rows.map((r) => r.id);
    });
    // Org A cannot see Org B's PENDING entry
    expect(orgAEntries).not.toContain(bankBPendingEntryId);

    // Org A cannot update Org B's tournament
    const trnUpdate = await withTenantTransaction(organizerA, async (tx) => {
      const res = await tx.query(
        "UPDATE tournaments SET status = 'CANCELLED' WHERE id = $1",
        [tournamentBId]
      );
      return res.rowCount;
    });
    expect(trnUpdate).toBe(0);

    // Org A cannot approve Org B's entry
    const entryUpdate = await withTenantTransaction(organizerA, async (tx) => {
      const res = await tx.query(
        "UPDATE tournament_entries SET status = 'APPROVED' WHERE id = $1",
        [bankBPendingEntryId]
      );
      return res.rowCount;
    });
    expect(entryUpdate).toBe(0);

    // Org B CAN approve its own tournament entry
    const orgBApprove = await withTenantTransaction(organizerB, async (tx) => {
      const res = await tx.query(
        "UPDATE tournament_entries SET status = 'APPROVED' WHERE id = $1",
        [bankBPendingEntryId]
      );
      return res.rowCount;
    });
    expect(orgBApprove).toBe(1);
  });

  it("blocks tenants and guests from reading audit_logs, bank_applications, invitations, and password_reset_tokens", async () => {
    for (const actor of [bankAManager, organizerA, null]) {
      const counts = await withTenantTransaction(actor, async (tx) => {
        const audits = await tx.query("SELECT id FROM audit_logs");
        const apps = await tx.query("SELECT id FROM organization_applications");
        const invs = await tx.query("SELECT id FROM invitations");
        const resets = await tx.query("SELECT id FROM password_reset_tokens");
        return {
          audits: audits.rows.length,
          apps: apps.rows.length,
          invs: invs.rows.length,
          resets: resets.rows.length,
        };
      });
      expect(counts).toEqual({ audits: 0, apps: 0, invs: 0, resets: 0 });
    }

    // GUEST can submit a PENDING organization application without RETURNING, cannot submit APPROVED
    const appId = crypto.randomUUID();
    await withTenantTransaction(null, async (tx) => {
      await tx.query(
        `INSERT INTO organization_applications (
           id, bank_name, short_name, bank_slug, city,
           applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
         )
         VALUES ($1, 'Guest Bank', 'GBK', 'guest-bank', 'Tashkent', 'Rep', 'guest-app@test.example', '+998901234567', 'Head', 'hash', 'PENDING')`,
        [appId]
      );
    });

    await expect(
      withTenantTransaction(null, (tx) =>
        tx.query(
          `INSERT INTO organization_applications (
             bank_name, short_name, bank_slug, city,
             applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
           )
           VALUES ('Evil Bank', 'EVL', 'evil-bank', 'Tashkent', 'Rep', 'evil@test.example', '+998901234567', 'Head', 'hash', 'APPROVED')`
        )
      )
    ).rejects.toThrow(/row-level security/i);
  });

  it("enforces strictly append-only audit_logs even for SUPER_ADMIN under bsl_app_runtime", async () => {
    // SUPER_ADMIN CAN read and insert audit logs
    const readCount = await withTenantTransaction(adminActor, async (tx) => {
      const res = await tx.query("SELECT id FROM audit_logs");
      return res.rows.length;
    });
    expect(readCount).toBeGreaterThanOrEqual(1);

    // Even SUPER_ADMIN under bsl_app_runtime CANNOT UPDATE or DELETE audit_logs (PostgreSQL GRANT privilege check)
    await expect(
      withTenantTransaction(adminActor, (tx) =>
        tx.query("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = $1", [
          auditLogId,
        ])
      )
    ).rejects.toThrow(/permission denied/i);

    await expect(
      withTenantTransaction(adminActor, (tx) =>
        tx.query("DELETE FROM audit_logs WHERE id = $1", [auditLogId])
      )
    ).rejects.toThrow(/permission denied/i);
  });

  it("allows AUTH_SYSTEM controlled access to invitations, password_reset_tokens, and bank status while staying restricted", async () => {
    const authData = await withAuthSystemTransaction(async (tx) => {
      const inv = await tx.query("SELECT id FROM invitations");
      const rst = await tx.query("SELECT id FROM password_reset_tokens");
      const susp = await tx.query<{ status: string }>(
        "SELECT status FROM organizations WHERE id = $1",
        [suspendedBankId]
      );
      return {
        invCount: inv.rows.length,
        rstCount: rst.rows.length,
        suspendedStatus: susp.rows[0]?.status,
      };
    });

    expect(authData.invCount).toBe(1);
    expect(authData.rstCount).toBe(1);
    expect(authData.suspendedStatus).toBe("SUSPENDED");

    // AUTH_SYSTEM still cannot tamper with audit_logs
    await expect(
      withAuthSystemTransaction((tx) =>
        tx.query("DELETE FROM audit_logs WHERE id = $1", [auditLogId])
      )
    ).rejects.toThrow(/permission denied/i);
  });
});
