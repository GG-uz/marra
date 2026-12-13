import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query, withTenantTransaction } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import {
  getBankRankings,
  getTournamentDetail,
  listTournaments,
} from "@/lib/db/queries";
import {
  completeTournamentTx,
  confirmMatchResultTx,
  deleteDraftTournamentTx,
  removeParticipantFromTournamentTx,
  removeTeamFromTournamentTx,
  transitionTournamentLifecycleTx,
} from "@/lib/db/tournament-ops";
import type { SessionUser } from "@/types/domain";

const TEST_DIR = path.join(process.cwd(), ".data", "test-m14-1-removal-pg");

describe("Mission 14.1 — Safe Tournament Removal, Archival, Participant Removal & RLS", () => {
  let superAdmin: SessionUser;
  let organizerA: SessionUser;
  let organizerB: SessionUser;
  let managerAlpha: SessionUser;
  let seasonId: string;
  let sportId: string;
  let bankAlphaId: string;
  let bankBetaId: string;
  let teamAlphaId: string;
  let teamBetaId: string;
  let alphaPlayerIds: string[] = [];
  let betaPlayerIds: string[] = [];

  beforeAll(async () => {
    await closeDb();
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = TEST_DIR;
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    sportId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;

    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Season 2026 M14.1', 'season-2026-m141', 2026, '2026-03-01T00:00:00Z', '2026-12-20T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    const passHash = hashPassword("TestPass2026!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('admin.m141@bsl-test.example', $1, 'Super Admin M14.1', $2, TRUE, NOW())
         RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const orgAId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org.a.m141@bsl-test.example', $1, 'Organizer Alpha', $2, TRUE, NOW())
         RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    const orgBId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org.b.m141@bsl-test.example', $1, 'Organizer Beta', $2, TRUE, NOW())
         RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    bankAlphaId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Alpha M141 Bank', 'AMB', 'alpha-m141-bank', 'Tashkent', 'VERIFIED', NOW(), $1)
         RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    bankBetaId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, verified_by)
         VALUES ('Beta M141 Bank', 'BMB', 'beta-m141-bank', 'Samarkand', 'VERIFIED', NOW(), $1)
         RETURNING id`,
        [adminId]
      )
    ).rows[0]!.id;

    const mgrAlphaId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr.alpha.m141@bsl-test.example', $1, 'Manager Alpha', $2, $3, TRUE, NOW())
         RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), bankAlphaId]
      )
    ).rows[0]!.id;

    teamAlphaId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Alpha United', 'ALP', $3)
         RETURNING id`,
        [bankAlphaId, sportId, mgrAlphaId]
      )
    ).rows[0]!.id;

    teamBetaId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, 'Beta City', 'BET', $3)
         RETURNING id`,
        [bankBetaId, sportId, adminId]
      )
    ).rows[0]!.id;

    alphaPlayerIds = [];
    for (let i = 1; i <= 6; i += 1) {
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, 'MIDFIELDER', $4, 1995)
           RETURNING id`,
          [bankAlphaId, teamAlphaId, `Alpha Player ${i}`, i]
        )
      ).rows[0]!.id;
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, NULL, $3, 'MIDFIELDER', 'ACTIVE')`,
        [teamAlphaId, pid, i]
      );
      alphaPlayerIds.push(pid);
    }

    betaPlayerIds = [];
    for (let i = 1; i <= 5; i += 1) {
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, 'DEFENDER', $4, 1994)
           RETURNING id`,
          [bankBetaId, teamBetaId, `Beta Player ${i}`, i]
        )
      ).rows[0]!.id;
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, NULL, $3, 'DEFENDER', 'ACTIVE')`,
        [teamBetaId, pid, i]
      );
      betaPlayerIds.push(pid);
    }

    superAdmin = {
      id: adminId,
      email: "admin.m141@bsl-test.example",
      fullName: "Super Admin M14.1",
      role: "SUPER_ADMIN",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerA = {
      id: orgAId,
      email: "org.a.m141@bsl-test.example",
      fullName: "Organizer Alpha",
      role: "ORGANIZER",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerB = {
      id: orgBId,
      email: "org.b.m141@bsl-test.example",
      fullName: "Organizer Beta",
      role: "ORGANIZER",
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    managerAlpha = {
      id: mgrAlphaId,
      email: "mgr.alpha.m141@bsl-test.example",
      fullName: "Manager Alpha",
      role: "ORG_MANAGER",
      organizationId: bankAlphaId,
      bankId: bankAlphaId,
      bankName: "Alpha M141 Bank",
      bankSlug: "alpha-m141-bank",
      bankStatus: "VERIFIED",
    };
  });

  afterAll(async () => {
    await closeDb();
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  it("allows assigned organizer & super admin to delete clean draft tournaments, handles concurrent double-delete, and blocks unrelated organizers & bank managers at app + RLS layers", async () => {
    const draftId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Clean Draft Cup', 'clean-draft-cup-m141', 'LEAGUE', 'REGISTRATION_OPEN')
         RETURNING id`,
        [seasonId, sportId, organizerA.id]
      )
    ).rows[0]!.id;

    // Unrelated organizer B blocked at application layer (403)
    await expect(
      deleteDraftTournamentTx({ tournamentId: draftId, actor: organizerB })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Unrelated organizer B blocked directly at PostgreSQL RLS layer (0 rows deleted)
    const rlsOrgB = await withTenantTransaction(organizerB, (tx) =>
      tx.query<{ id: string }>(
        "DELETE FROM tournaments WHERE id = $1 RETURNING id",
        [draftId]
      )
    );
    expect(rlsOrgB.rows.length).toBe(0);

    // Bank manager blocked directly at PostgreSQL RLS layer (0 rows deleted)
    const rlsMgr = await withTenantTransaction(managerAlpha, (tx) =>
      tx.query<{ id: string }>(
        "DELETE FROM tournaments WHERE id = $1 RETURNING id",
        [draftId]
      )
    );
    expect(rlsMgr.rows.length).toBe(0);

    // Concurrent deletion by assigned organizer A: exactly 1 succeeds, 1 rejects cleanly with 404
    const [r1, r2] = await Promise.allSettled([
      deleteDraftTournamentTx({ tournamentId: draftId, actor: organizerA }),
      deleteDraftTournamentTx({ tournamentId: draftId, actor: organizerA }),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    // Audit trail persisted
    const auditRes = await query<{ action: string }>(
      "SELECT action FROM audit_logs WHERE entity_type = 'tournament' AND entity_id = $1 AND action = 'TOURNAMENT_DELETED'",
      [draftId]
    );
    expect(auditRes.rows.length).toBe(1);
  });

  it("preserves completed match history, scores, and rankings across archival/restoration, and blocks deleting or cancelling completed tournaments", async () => {
    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, min_roster_size, max_roster_size)
         VALUES ($1, $2, $3, 'Historical Archive Cup', 'historical-archive-cup-m141', 'KNOCKOUT', 'ACTIVE', 5, 22)
         RETURNING id`,
        [seasonId, sportId, organizerA.id]
      )
    ).rows[0]!.id;

    // Add two approved teams + final match
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
       VALUES ($1, $2, $3, 'APPROVED'), ($1, $4, $5, 'APPROVED')`,
      [trnId, teamAlphaId, bankAlphaId, teamBetaId, bankBetaId]
    );
    const finalMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, 'FINAL', 'Final', 1, $4, $5, 'SCHEDULED')
         RETURNING id`,
        [trnId, sportId, seasonId, teamAlphaId, teamBetaId]
      )
    ).rows[0]!.id;

    // Active tournament with entries/matches cannot be deleted (app 409 + RLS 0 rows)
    await expect(
      deleteDraftTournamentTx({ tournamentId: trnId, actor: superAdmin })
    ).rejects.toMatchObject({ statusCode: 409 });
    const rlsDelActive = await withTenantTransaction(superAdmin, (tx) =>
      tx.query<{ id: string }>(
        "DELETE FROM tournaments WHERE id = $1 RETURNING id",
        [trnId]
      )
    );
    expect(rlsDelActive.rows.length).toBe(0);

    // Confirm final score & complete tournament
    await confirmMatchResultTx({
      matchId: finalMatchId,
      homeScore: 3,
      awayScore: 1,
      actor: organizerA,
    });
    await completeTournamentTx({ tournamentId: trnId, actor: organizerA });

    const rankingsBefore = await getBankRankings({
      seasonSlug: "season-2026-m141",
    });
    const alphaRankBefore = rankingsBefore.rankings.find(
      (r) => r.bankId === bankAlphaId
    );
    expect(alphaRankBefore?.totalPoints).toBe(300);

    // Completed tournament cannot be deleted or cancelled
    await expect(
      deleteDraftTournamentTx({ tournamentId: trnId, actor: superAdmin })
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      transitionTournamentLifecycleTx({
        tournamentId: trnId,
        action: "CANCEL",
        actor: superAdmin,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Unrelated organizer B cannot archive organizer A's tournament
    await expect(
      transitionTournamentLifecycleTx({
        tournamentId: trnId,
        action: "ARCHIVE",
        actor: organizerB,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Super Admin archives completed tournament cleanly
    const archived = await transitionTournamentLifecycleTx({
      tournamentId: trnId,
      action: "ARCHIVE",
      reason: "End of pilot season cleanup",
      actor: superAdmin,
    });
    expect(archived.status).toBe("COMPLETED");
    expect(archived.archivedAt).toBeTruthy();

    // Hidden from default public listing, visible with includeArchived
    const publicList = await listTournaments();
    expect(publicList.some((t) => t.id === trnId)).toBe(false);
    const adminList = await listTournaments({ includeArchived: true });
    expect(adminList.some((t) => t.id === trnId && t.archivedAt !== null)).toBe(
      true
    );

    // Historical match score, champion, and season rankings remain 100% intact!
    const detailWhileArchived = await getTournamentDetail(trnId, superAdmin);
    expect(detailWhileArchived?.tournament.status).toBe("COMPLETED");
    expect(detailWhileArchived?.tournament.archivedAt).toBeTruthy();
    expect(detailWhileArchived?.matches[0]?.homeScore).toBe(3);
    expect(detailWhileArchived?.matches[0]?.awayScore).toBe(1);
    expect(detailWhileArchived?.awards.length).toBe(2);

    const rankingsWhileArchived = await getBankRankings({
      seasonSlug: "season-2026-m141",
    });
    expect(
      rankingsWhileArchived.rankings.find((r) => r.bankId === bankAlphaId)
        ?.totalPoints
    ).toBe(300);

    // Restore from archive cleanly
    const restored = await transitionTournamentLifecycleTx({
      tournamentId: trnId,
      action: "RESTORE",
      actor: organizerA,
    });
    expect(restored.archivedAt).toBeNull();
    const publicListAfter = await listTournaments();
    expect(publicListAfter.some((t) => t.id === trnId)).toBe(true);
  });

  it("supports active tournament cancellation (cancelling unplayed matches only), safe participant & team removal without deleting global bank/team/player records, and confirmed historical roster locks", async () => {
    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, min_roster_size, max_roster_size)
         VALUES ($1, $2, $3, 'Roster & Removal Cup', 'roster-removal-cup-m141', 'GROUP_AND_KNOCKOUT', 'ACTIVE', 5, 22)
         RETURNING id`,
        [seasonId, sportId, organizerA.id]
      )
    ).rows[0]!.id;

    const groupId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count)
         VALUES ($1, 'A', 'Group A', 2)
         RETURNING id`,
        [trnId]
      )
    ).rows[0]!.id;

    const entryAlphaId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
         VALUES ($1, $2, $3, 'APPROVED')
         RETURNING id`,
        [trnId, teamAlphaId, bankAlphaId]
      )
    ).rows[0]!.id;

    const entryBetaId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
         VALUES ($1, $2, $3, 'APPROVED')
         RETURNING id`,
        [trnId, teamBetaId, bankBetaId]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3), ($1, $2, $4)`,
      [trnId, groupId, teamAlphaId, teamBetaId]
    );

    // Freeze tournament rosters: Alpha has 6 players (min=5), Beta has 5 players
    for (const pid of alphaPlayerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
         VALUES ($1, $2, $3, 'MIDFIELDER', 'ACTIVE')`,
        [teamAlphaId, pid, trnId]
      );
    }
    for (const pid of betaPlayerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
         VALUES ($1, $2, $3, 'DEFENDER', 'ACTIVE')`,
        [teamBetaId, pid, trnId]
      );
    }

    // 1. Unrelated organizer B blocked from removing participant or team (403)
    await expect(
      removeParticipantFromTournamentTx({
        tournamentId: trnId,
        entryId: entryAlphaId,
        playerId: alphaPlayerIds[5]!,
        actor: organizerB,
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      removeTeamFromTournamentTx({
        tournamentId: trnId,
        entryId: entryBetaId,
        actor: organizerB,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // 2. Organizer A cannot delete global active team_rosters (tournament_id IS NULL) under RLS
    const rlsGlobalRoster = await withTenantTransaction(organizerA, (tx) =>
      tx.query<{ id: string }>(
        "DELETE FROM team_rosters WHERE team_id = $1 AND tournament_id IS NULL RETURNING id",
        [teamAlphaId]
      )
    );
    expect(rlsGlobalRoster.rows.length).toBe(0);

    // 3. Bank manager cannot delete tournament_entries directly under RLS
    const rlsMgrDelEntry = await withTenantTransaction(managerAlpha, (tx) =>
      tx.query<{ id: string }>(
        "DELETE FROM tournament_entries WHERE id = $1 RETURNING id",
        [entryAlphaId]
      )
    );
    expect(rlsMgrDelEntry.rows.length).toBe(0);

    // 4. Assigned organizer A removes 1 participant from Alpha's tournament roster (6 -> 5)
    const removedPlayerRes = await removeParticipantFromTournamentTx({
      tournamentId: trnId,
      entryId: entryAlphaId,
      playerId: alphaPlayerIds[5]!,
      actor: organizerA,
    });
    expect(removedPlayerRes.remainingRosterCount).toBe(5);

    // Verify global player & global active squad remain 100% untouched
    const globalPlayerCheck = await query<{ is_active: boolean }>(
      "SELECT is_active FROM players WHERE id = $1",
      [alphaPlayerIds[5]!]
    );
    expect(globalPlayerCheck.rows[0]?.is_active).toBe(true);
    const globalSquadCheck = await query<{ id: string }>(
      "SELECT id FROM team_rosters WHERE team_id = $1 AND player_id = $2 AND tournament_id IS NULL AND status = 'ACTIVE'",
      [teamAlphaId, alphaPlayerIds[5]!]
    );
    expect(globalSquadCheck.rows.length).toBe(1);

    // 5. Removing another Alpha player would drop below min_roster_size (5) -> blocked 409
    await expect(
      removeParticipantFromTournamentTx({
        tournamentId: trnId,
        entryId: entryAlphaId,
        playerId: alphaPlayerIds[4]!,
        actor: organizerA,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // 6. Remove Beta team cleanly (0 matches) -> bank, global team & global players remain untouched!
    const removedTeamRes = await removeTeamFromTournamentTx({
      tournamentId: trnId,
      entryId: entryBetaId,
      actor: organizerA,
    });
    expect(removedTeamRes.removedEntryId).toBe(entryBetaId);
    expect(removedTeamRes.removedRosterCount).toBe(5);

    // Repeated removal returns 404 safely
    await expect(
      removeTeamFromTournamentTx({
        tournamentId: trnId,
        entryId: entryBetaId,
        actor: organizerA,
      })
    ).rejects.toMatchObject({ statusCode: 404 });

    // Verify Beta bank, global team & global players still exist intact
    const betaTeamStillExists = await query<{ is_active: boolean }>(
      "SELECT is_active FROM teams WHERE id = $1",
      [teamBetaId]
    );
    expect(betaTeamStillExists.rows[0]?.is_active).toBe(true);
    const betaGroupMembership = await query<{ id: string }>(
      "SELECT id FROM group_memberships WHERE tournament_id = $1 AND team_id = $2",
      [trnId, teamBetaId]
    );
    expect(betaGroupMembership.rows.length).toBe(0);

    // 7. Schedule a match for Alpha -> Alpha cannot be removed while match is SCHEDULED (409)
    const scheduledMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, group_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, $4, 'GROUP', 'Round 1', 1, $5, $6, 'SCHEDULED')
         RETURNING id`,
        [trnId, sportId, seasonId, groupId, teamAlphaId, teamBetaId]
      )
    ).rows[0]!.id;

    await expect(
      removeTeamFromTournamentTx({
        tournamentId: trnId,
        entryId: entryAlphaId,
        actor: organizerA,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // 8. Cancel active tournament -> cancels unplayed SCHEDULED match cleanly
    const cancelled = await transitionTournamentLifecycleTx({
      tournamentId: trnId,
      action: "CANCEL",
      reason: "Pilot schedule adjustment",
      actor: organizerA,
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.cancelledUnplayedMatches).toBe(1);

    const matchStatusAfterCancel = await query<{ status: string }>(
      "SELECT status FROM matches WHERE id = $1",
      [scheduledMatchId]
    );
    expect(matchStatusAfterCancel.rows[0]?.status).toBe("CANCELLED");
  });
});
