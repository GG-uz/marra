import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query, withTenantTransaction } from "@/lib/db/client";
import { generateSecureToken, hashPassword, hashToken } from "@/lib/auth/password";
import { createSession, getSessionUserByToken } from "@/lib/auth/session";
import { acceptInvitationTx, requestPasswordResetTx } from "@/lib/auth/onboarding";
import { completeTournamentTx, confirmMatchResultTx } from "@/lib/db/tournament-ops";
import { LocalPersistentLogoStorage } from "@/lib/storage/logo-storage";
import type { SessionUser } from "@/types/domain";

const DRILL_ROOT = path.join(process.cwd(), ".data", "m13-security-drill");
const TINY_PNG = new Uint8Array(
  Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
    "hex"
  )
);

function loadMigrationSql(filename: string): string {
  return fs.readFileSync(
    path.join(process.cwd(), "supabase", "migrations", filename),
    "utf8"
  );
}

describe("Mission 13 — Migration Upgrade (0001-0004 -> 0005), Concurrency, SMTP Resilience & Backup/Restore Drill", () => {
  afterAll(async () => {
    await closeDb();
    if (fs.existsSync(DRILL_ROOT)) {
      fs.rmSync(DRILL_ROOT, { recursive: true, force: true });
    }
  });

  it("upgrades an existing 0001-0004 database cleanly to 0005 and enforces new RLS + unique constraints", async () => {
    const pg = new PGlite();
    await pg.waitReady;

    await pg.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const preMigrations = [
      "0001_initial_schema.sql",
      "0002_rls_policies.sql",
      "0003_runtime_rls_and_auth_tokens.sql",
      "0004_reapply_withdrawn_entries_rls.sql",
    ];
    for (const file of preMigrations) {
      await pg.exec(loadMigrationSql(file));
      await pg.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
    }

    // Seed pre-existing data prior to applying migration 0005
    const bankId = (
      await pg.query<{ id: string }>(
        `INSERT INTO banks (name, short_name, slug, city, status)
         VALUES ('Legacy Pre-0005 Bank', 'LPB', 'legacy-pre-0005', 'Tashkent', 'VERIFIED')
         RETURNING id`
      )
    ).rows[0]!.id;

    const rolesRes = await pg.query<{ id: string; code: string }>("SELECT id, code FROM roles");
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    const footballId = (
      await pg.query<{ id: string }>("SELECT id FROM sports WHERE slug = 'football'")
    ).rows[0]!.id;

    const mgrId = (
      await pg.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, bank_id, is_active)
         VALUES ('mgr.pre0005@test.example', $1, 'Legacy Manager', $2, $3, TRUE)
         RETURNING id`,
        [hashPassword("Password2026!"), roleMap.get("BANK_MANAGER"), bankId]
      )
    ).rows[0]!.id;

    const teamId = (
      await pg.query<{ id: string }>(
        `INSERT INTO teams (bank_id, sport_id, name, short_code)
         VALUES ($1, $2, 'Legacy FC', 'LFC') RETURNING id`,
        [bankId, footballId]
      )
    ).rows[0]!.id;

    const playerId = (
      await pg.query<{ id: string }>(
        `INSERT INTO players (bank_id, primary_team_id, full_name, position, jersey_number)
         VALUES ($1, $2, 'Legacy Player', 'FORWARD', 9) RETURNING id`,
        [bankId, teamId]
      )
    ).rows[0]!.id;

    const seasonId = (
      await pg.query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Upgrade 2026', 'upgrade-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    const trnId = (
      await pg.query<{ id: string }>(
        `INSERT INTO tournaments (season_id, sport_id, name, slug, format, status, max_teams, min_roster_size, max_roster_size)
         VALUES ($1, $2, 'Upgrade Cup', 'upgrade-cup', 'LEAGUE', 'REGISTRATION_OPEN', 8, 1, 22)
         RETURNING id`,
        [seasonId, footballId]
      )
    ).rows[0]!.id;

    await pg.query(
      `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status)
       VALUES ($1, $2, $3, $4, 'WITHDRAWN')`,
      [trnId, teamId, bankId, mgrId]
    );
    const withdrawnRosterId = (
      await pg.query<{ id: string }>(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
         VALUES ($1, $2, $3, 'FORWARD', 'ACTIVE') RETURNING id`,
        [teamId, playerId, trnId]
      )
    ).rows[0]!.id;

    await pg.query(
      `INSERT INTO bank_applications (
         bank_name, short_name, bank_slug, city, applicant_name, applicant_email,
         applicant_phone, applicant_title, password_hash, status
       ) VALUES (
         'Pre-0005 Applicant', 'P5A', 'pre-0005-app', 'Tashkent', 'Lead', 'pre0005@test.example',
         '+998711111111', 'Lead', $1, 'PENDING'
       )`,
      [hashPassword("Password2026!")]
    );

    // Upgrade to 0005 on top of existing database
    const m5 = "0005_pending_bank_app_unique_and_unapproved_roster_rls.sql";
    await pg.exec(loadMigrationSql(m5));
    await pg.query("INSERT INTO schema_migrations (version) VALUES ($1)", [m5]);

    const appliedCount = await pg.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM schema_migrations"
    );
    expect(Number(appliedCount.rows[0]?.cnt)).toBe(5);

    // Duplicate PENDING email is now blocked on upgraded DB
    await expect(
      pg.query(
        `INSERT INTO bank_applications (
           bank_name, short_name, bank_slug, city, applicant_name, applicant_email,
           applicant_phone, applicant_title, password_hash, status
         ) VALUES (
           'Dup Bank', 'DUP', 'dup-bank', 'Tashkent', 'Lead', 'PRE0005@test.example',
           '+998711111112', 'Lead', $1, 'PENDING'
         )`,
        [hashPassword("Password2026!")]
      )
    ).rejects.toThrow(/bank_applications_pending_email_unique_idx|unique/i);

    // Under restricted bsl_app_runtime role, WITHDRAWN roster in REGISTRATION_OPEN can be deleted
    const deletedCount = await pg.transaction(async (tx) => {
      await tx.query("SET LOCAL ROLE bsl_app_runtime");
      await tx.query("SELECT set_config('app.current_user_id', $1, true)", [mgrId]);
      await tx.query("SELECT set_config('app.current_role', 'BANK_MANAGER', true)");
      await tx.query("SELECT set_config('app.current_bank_id', $1, true)", [bankId]);
      const res = await tx.query("DELETE FROM team_rosters WHERE id = $1", [
        withdrawnRosterId,
      ]);
      return res.affectedRows ?? 0;
    });
    expect(deletedCount).toBe(1);

    await pg.close();
  });

  it("enforces atomic single-use concurrency on tournament completion & invitation acceptance, expires sessions, and stays resilient when SMTP is down", async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>("SELECT id, code FROM roles");
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    const footballId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;

    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
         VALUES ('org.m13@test.example', $1, 'M13 Organizer', $2, TRUE) RETURNING id`,
        [hashPassword("Password2026!"), roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;
    const organizer: SessionUser = {
      id: orgId,
      email: "org.m13@test.example",
      fullName: "M13 Organizer",
      role: "ORGANIZER",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };

    // 1. Expired & revoked sessions return null
    const freshSession = await createSession(orgId, { ipAddress: "127.0.0.1" });
    expect(await getSessionUserByToken(freshSession.token)).not.toBeNull();
    await query(
      "UPDATE user_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE token_hash = $1",
      [hashToken(freshSession.token)]
    );
    expect(await getSessionUserByToken(freshSession.token)).toBeNull();

    // 2. Concurrent invitation acceptance: exactly 1 succeeds, 1 rejects (409)
    const rawInvToken = generateSecureToken(24);
    await query(
      `INSERT INTO invitations (email, full_name, role_id, token_hash, invited_by, expires_at)
       VALUES ('race.invite@test.example', 'Race User', $1, $2, $3, NOW() + INTERVAL '1 day')`,
      [roleMap.get("ORGANIZER"), hashToken(rawInvToken), orgId]
    );
    const invResults = await Promise.allSettled([
      acceptInvitationTx({ token: rawInvToken, password: "RacePass2026!" }),
      acceptInvitationTx({ token: rawInvToken, password: "RacePass2026!" }),
    ]);
    expect(invResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(invResults.filter((r) => r.status === "rejected")).toHaveLength(1);

    // 3. Concurrent tournament completion: exactly 1 succeeds, 0 duplicate awards
    const bank1 = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status)
         VALUES ('Conc Bank 1', 'CB1', 'conc-bank-1', 'Tashkent', 'VERIFIED') RETURNING id`
      )
    ).rows[0]!.id;
    const bank2 = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status)
         VALUES ('Conc Bank 2', 'CB2', 'conc-bank-2', 'Tashkent', 'VERIFIED') RETURNING id`
      )
    ).rows[0]!.id;
    const team1 = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code)
         VALUES ($1, $2, 'CB1 FC', 'CB1') RETURNING id`,
        [bank1, footballId]
      )
    ).rows[0]!.id;
    const team2 = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code)
         VALUES ($1, $2, 'CB2 FC', 'CB2') RETURNING id`,
        [bank2, footballId]
      )
    ).rows[0]!.id;
    const seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Conc 2026', 'conc-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;
    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, max_teams, min_roster_size, max_roster_size)
         VALUES ($1, $2, $3, 'Concurrency Cup', 'conc-cup', 'KNOCKOUT', 'ACTIVE', 4, 1, 22) RETURNING id`,
        [seasonId, footballId, orgId]
      )
    ).rows[0]!.id;
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
       VALUES ($1, $2, $3, $4, 'APPROVED'), ($1, $5, $6, $4, 'APPROVED')`,
      [trnId, team1, bank1, orgId, team2, bank2]
    );
    const finalId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, 'FINAL', 'Final', 1, $4, $5, 'SCHEDULED') RETURNING id`,
        [trnId, footballId, seasonId, team1, team2]
      )
    ).rows[0]!.id;
    await confirmMatchResultTx({
      matchId: finalId,
      homeScore: 2,
      awayScore: 0,
      actor: organizer,
    });

    const compResults = await Promise.allSettled([
      completeTournamentTx({ tournamentId: trnId, actor: organizer }),
      completeTournamentTx({ tournamentId: trnId, actor: organizer }),
    ]);
    expect(compResults.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(compResults.filter((r) => r.status === "rejected")).toHaveLength(1);
    const awardCount = await query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM ranking_awards WHERE tournament_id = $1",
      [trnId]
    );
    expect(Number(awardCount.rows[0]?.cnt)).toBe(2);

    // 4. SMTP outage resilience during password reset: does NOT throw 500 and rolls back undelivered token
    const prevTransport = process.env.MAIL_TRANSPORT;
    const prevHost = process.env.SMTP_HOST;
    const prevPort = process.env.SMTP_PORT;
    try {
      process.env.MAIL_TRANSPORT = "smtp";
      process.env.SMTP_HOST = "127.0.0.1";
      process.env.SMTP_PORT = "1"; // unreachable port -> ECONNREFUSED immediately
      const resetRes = await requestPasswordResetTx({
        email: "org.m13@test.example",
        baseUrl: "http://127.0.0.1:3000",
        ipAddress: "127.0.0.1",
      });
      expect(resetRes.dispatched).toBe(false);

      const unusedTokens = await query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM password_reset_tokens WHERE user_id = $1 AND used_at IS NULL",
        [orgId]
      );
      expect(Number(unusedTokens.rows[0]?.cnt)).toBe(0);
    } finally {
      if (prevTransport === undefined) delete process.env.MAIL_TRANSPORT;
      else process.env.MAIL_TRANSPORT = prevTransport;
      if (prevHost === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = prevHost;
      if (prevPort === undefined) delete process.env.SMTP_PORT;
      else process.env.SMTP_PORT = prevPort;
    }

    // Also verify restricted-role transaction context works cleanly
    const roleCheck = await withTenantTransaction(organizer, (tx) =>
      tx.query<{ current_user: string }>("SELECT current_user")
    );
    expect(roleCheck.rows[0]?.current_user).toBe("bsl_app_runtime");
  });

  it("completes a full disposable backup & restore verification drill (PostgreSQL data + checksum + uploaded bank logo)", async () => {
    const srcUploadsDir = path.join(DRILL_ROOT, "src-uploads");
    const backupDir = path.join(DRILL_ROOT, "backup-artifacts");
    const restoredUploadsDir = path.join(DRILL_ROOT, "restored-uploads");
    fs.mkdirSync(backupDir, { recursive: true });
    fs.mkdirSync(restoredUploadsDir, { recursive: true });

    // 1. Initialize disposable source database with all 5 migrations + synthetic records
    const sourcePg = new PGlite();
    await sourcePg.waitReady;
    await sourcePg.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    for (const file of [
      "0001_initial_schema.sql",
      "0002_rls_policies.sql",
      "0003_runtime_rls_and_auth_tokens.sql",
      "0004_reapply_withdrawn_entries_rls.sql",
      "0005_pending_bank_app_unique_and_unapproved_roster_rls.sql",
    ]) {
      await sourcePg.exec(loadMigrationSql(file));
      await sourcePg.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
    }

    const logoFilename = `${crypto.randomUUID()}.png`;
    const srcStorage = new LocalPersistentLogoStorage(srcUploadsDir);
    const storedLogo = await srcStorage.put(logoFilename, TINY_PNG, "image/png");

    const bankId = (
      await sourcePg.query<{ id: string }>(
        `INSERT INTO banks (name, short_name, slug, city, logo_url, status)
         VALUES ('Drill Restore Bank', 'DRB', 'drill-restore-bank', 'Tashkent', $1, 'VERIFIED')
         RETURNING id`,
        [storedLogo.publicUrl]
      )
    ).rows[0]!.id;

    await sourcePg.query(
      `INSERT INTO audit_logs (actor_role, action, entity_type, entity_id, after_json)
       VALUES ('SUPER_ADMIN', 'DRILL_SEED_VERIFIED', 'bank', $1, '{"ok":true}'::jsonb)`,
      [bankId]
    );

    // 2. Create compressed backup artifact + SHA-256 checksum + uploads backup
    const dumpBlob = await sourcePg.dumpDataDir("gzip");
    const dumpBuf = Buffer.from(await dumpBlob.arrayBuffer());
    const dumpPath = path.join(backupDir, "bsl-drill.tar.gz");
    fs.writeFileSync(dumpPath, dumpBuf);
    const expectedSha = crypto.createHash("sha256").update(dumpBuf).digest("hex");
    fs.writeFileSync(`${dumpPath}.sha256`, `${expectedSha}  bsl-drill.tar.gz\n`);

    const logoBackupPath = path.join(backupDir, logoFilename);
    fs.copyFileSync(path.join(srcUploadsDir, logoFilename), logoBackupPath);
    await sourcePg.close();

    // 3. Verify checksum integrity before restoration
    const diskBuf = fs.readFileSync(dumpPath);
    const actualSha = crypto.createHash("sha256").update(diskBuf).digest("hex");
    expect(actualSha).toBe(expectedSha);

    // 4. Restore into a completely fresh disposable PostgreSQL instance + restored uploads dir
    const restoredBlob = new Blob([diskBuf], { type: "application/gzip" });
    const restoredPg = new PGlite({ loadDataDir: restoredBlob });
    await restoredPg.waitReady;

    fs.copyFileSync(logoBackupPath, path.join(restoredUploadsDir, logoFilename));
    const restoredStorage = new LocalPersistentLogoStorage(restoredUploadsDir);

    // 5. Verify restored database & uploaded logo parity
    const migrationsRes = await restoredPg.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM schema_migrations"
    );
    expect(Number(migrationsRes.rows[0]?.cnt)).toBe(5);

    const restoredBank = await restoredPg.query<{
      name: string;
      logo_url: string;
      status: string;
    }>("SELECT name, logo_url, status FROM banks WHERE id = $1", [bankId]);
    expect(restoredBank.rows[0]?.name).toBe("Drill Restore Bank");
    expect(restoredBank.rows[0]?.logo_url).toBe(storedLogo.publicUrl);
    expect(restoredBank.rows[0]?.status).toBe("VERIFIED");

    const restoredAudit = await restoredPg.query<{ action: string }>(
      "SELECT action FROM audit_logs WHERE entity_id = $1",
      [bankId]
    );
    expect(restoredAudit.rows[0]?.action).toBe("DRILL_SEED_VERIFIED");

    const restoredLogoObj = await restoredStorage.get(logoFilename);
    expect(restoredLogoObj).not.toBeNull();
    expect(Buffer.from(restoredLogoObj!.bytes).equals(Buffer.from(TINY_PNG))).toBe(true);

    await restoredPg.close();
  });
});
