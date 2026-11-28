import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { hashPassword } from "@/lib/auth/password";

function loadMigrationSql(filename: string): string {
  return fs.readFileSync(
    path.join(process.cwd(), "supabase", "migrations", filename),
    "utf8"
  );
}

describe("Migration 0007 — MARRA v2 Upgrade (0001-0006 -> 0007), Backfill, Constraints & Append-Only Ledger", () => {
  it("upgrades populated 0001-0006 database cleanly to 0007 without mutating audit_logs and enforces new invariants", async () => {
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
      "0005_pending_bank_app_unique_and_unapproved_roster_rls.sql",
      "0006_tournament_archive_and_removal_rls.sql",
    ];
    for (const file of preMigrations) {
      await pg.exec(loadMigrationSql(file));
      await pg.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
    }

    // Seed pre-0007 legacy data (banks, BANK_MANAGER user, sports, tournament, match, append-only audit_logs)
    const rolesPre = await pg.query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMapPre = new Map(rolesPre.rows.map((r) => [r.code, r.id]));
    const footballId = (
      await pg.query<{ id: string }>("SELECT id FROM sports WHERE slug = 'football'")
    ).rows[0]!.id;

    const bankId = (
      await pg.query<{ id: string }>(
        `INSERT INTO banks (name, short_name, slug, city, status)
         VALUES ('Legacy University Prep', 'LUP', 'legacy-uni', 'Tashkent', 'VERIFIED')
         RETURNING id`
      )
    ).rows[0]!.id;

    const mgrId = (
      await pg.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, bank_id, is_active)
         VALUES ('mgr.pre0007@test.example', $1, 'Legacy Manager', $2, $3, TRUE)
         RETURNING id`,
        [hashPassword("Password2026!"), roleMapPre.get("BANK_MANAGER"), bankId]
      )
    ).rows[0]!.id;

    const orgUserId = (
      await pg.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
         VALUES ('org.pre0007@test.example', $1, 'Legacy Organizer', $2, TRUE)
         RETURNING id`,
        [hashPassword("Password2026!"), roleMapPre.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const teamAId = (
      await pg.query<{ id: string }>(
        `INSERT INTO teams (bank_id, sport_id, name, short_code)
         VALUES ($1, $2, 'Legacy Team A', 'LTA') RETURNING id`,
        [bankId, footballId]
      )
    ).rows[0]!.id;

    const teamBId = (
      await pg.query<{ id: string }>(
        `INSERT INTO teams (bank_id, sport_id, name, short_code)
         VALUES ($1, $2, 'Legacy Team B', 'LTB') RETURNING id`,
        [bankId, footballId]
      )
    ).rows[0]!.id;

    const seasonId = (
      await pg.query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Pre-0007 Season', 'pre-0007-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    const trnId = (
      await pg.query<{ id: string }>(
        `INSERT INTO tournaments (season_id, sport_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Pre-0007 Cup', 'pre-0007-cup', 'KNOCKOUT', 'ACTIVE')
         RETURNING id`,
        [seasonId, footballId, orgUserId]
      )
    ).rows[0]!.id;

    const legacyMatchId = (
      await pg.query<{ id: string }>(
        `INSERT INTO matches (tournament_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, 'FINAL', 'Final', 1, $2, $3, 'SCHEDULED') RETURNING id`,
        [trnId, teamAId, teamBId]
      )
    ).rows[0]!.id;

    await pg.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id)
       VALUES ($1, 'BANK_MANAGER', 'LEGACY_EVENT', 'bank', $2)`,
      [mgrId, bankId]
    );

    // Apply migration 0007 cleanly on top of populated DB
    const m7 = "0007_marra_v2_universities_and_ratings.sql";
    await pg.exec(loadMigrationSql(m7));
    await pg.query("INSERT INTO schema_migrations (version) VALUES ($1)", [m7]);

    // 1. Verify organizations rename + default type='UNIVERSITY'
    const orgRow = await pg.query<{ id: string; type: string }>(
      "SELECT id, type FROM organizations WHERE id = $1",
      [bankId]
    );
    expect(orgRow.rows[0]).toEqual({ id: bankId, type: "UNIVERSITY" });

    // 2. Verify FK-safe role rename: user.role_id still resolves to ORG_MANAGER, while audit_logs remained untouched
    const userRole = await pg.query<{ code: string; organization_id: string }>(
      `SELECT r.code, u.organization_id
       FROM users u JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
      [mgrId]
    );
    expect(userRole.rows[0]).toEqual({ code: "ORG_MANAGER", organization_id: bankId });

    const auditCheck = await pg.query<{ actor_role: string }>(
      "SELECT actor_role FROM audit_logs WHERE entity_id = $1",
      [bankId]
    );
    expect(auditCheck.rows[0]?.actor_role).toBe("BANK_MANAGER");

    // 3. Verify matches safe backfill (discipline_id & season_id NOT NULL) + nullable tournament_id + QUALIFICATION check
    const matchBackfilled = await pg.query<{
      discipline_id: string;
      season_id: string;
      match_type: string;
      is_rated: boolean;
    }>(
      "SELECT discipline_id, season_id, match_type, is_rated FROM matches WHERE id = $1",
      [legacyMatchId]
    );
    expect(matchBackfilled.rows[0]).toEqual({
      discipline_id: footballId,
      season_id: seasonId,
      match_type: "CHAMPIONSHIP",
      is_rated: true,
    });

    // Standalone match (tournament_id = NULL) with QUALIFICATION & is_rated = FALSE succeeds
    const qualMatch = await pg.query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, home_team_id, away_team_id, status
       )
       VALUES (NULL, $1, $2, 'QUALIFICATION', 'QUALIFICATION', FALSE, 'Qualifier 1', 1, $3, $4, 'SCHEDULED')
       RETURNING id`,
      [footballId, seasonId, teamAId, teamBId]
    );
    expect(qualMatch.rows[0]?.id).toBeTruthy();

    // Hard DB constraint: QUALIFICATION with is_rated = TRUE MUST be rejected!
    await expect(
      pg.query(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, stage, match_type, is_rated,
           round_name, match_number, home_team_id, away_team_id, status
         )
         VALUES (NULL, $1, $2, 'QUALIFICATION', 'QUALIFICATION', TRUE, 'Bad Qualifier', 2, $3, $4, 'SCHEDULED')`,
        [footballId, seasonId, teamAId, teamBId]
      )
    ).rejects.toThrow(/matches_qualification_unrated_check|check/i);

    // 4. Verify new tables & append-only rating_ledger enforcement under bsl_app_runtime
    const ledgerId = await pg.transaction(async (tx) => {
      await tx.query("SET LOCAL ROLE bsl_app_runtime");
      await tx.query("SELECT set_config('app.current_user_id', $1, true)", [orgUserId]);
      await tx.query("SELECT set_config('app.current_role', 'ORGANIZER', true)");

      await tx.query(
        `INSERT INTO organization_discipline_ratings (season_id, organization_id, discipline_id, rating_m, peak_rating_m, rated_events_count, wins)
         VALUES ($1, $2, $3, 1024, 1024, 1, 1)`,
        [seasonId, bankId, footballId]
      );

      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO rating_ledger (season_id, organization_id, discipline_id, source_type, source_id, rating_before, delta, rating_after, meta_json)
         VALUES ($1, $2, $3, 'ELO_MATCH', $4, 1000, 24, 1024, '{"k":48}'::jsonb)
         RETURNING id`,
        [seasonId, bankId, footballId, legacyMatchId]
      );

      await tx.query(
        `INSERT INTO competition_placements (tournament_id, organization_id, team_id, placement, score)
         VALUES ($1, $2, NULL, 1, 95.5)`,
        [trnId, bankId]
      );

      return inserted.rows[0]!.id;
    });
    expect(ledgerId).toBeTruthy();

    // rating_ledger UPDATE & DELETE blocked under bsl_app_runtime (append-only!)
    await expect(
      pg.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE bsl_app_runtime");
        await tx.query("SELECT set_config('app.current_role', 'SUPER_ADMIN', true)");
        await tx.query("UPDATE rating_ledger SET delta = 999 WHERE id = $1", [ledgerId]);
      })
    ).rejects.toThrow(/permission denied/i);

    await expect(
      pg.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE bsl_app_runtime");
        await tx.query("SELECT set_config('app.current_role', 'SUPER_ADMIN', true)");
        await tx.query("DELETE FROM rating_ledger WHERE id = $1", [ledgerId]);
      })
    ).rejects.toThrow(/permission denied/i);

    // 5. Verify 1-active-team-per-organization-per-tournament unique index preserved after column rename
    await pg.query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
       VALUES ($1, $2, $3, 'APPROVED')`,
      [trnId, teamAId, bankId]
    );
    await expect(
      pg.query(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
         VALUES ($1, $2, $3, 'PENDING')`,
        [trnId, teamBId, bankId]
      )
    ).rejects.toThrow(/unique|tournament_entries_one_active_bank_idx/i);

    await pg.close();
  });
});
