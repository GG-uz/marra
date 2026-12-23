import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closeDb,
  ensureDbReady,
  query,
  withTenantTransaction,
} from "@/lib/db/client";
import { generateSecureToken, hashPassword, hashToken } from "@/lib/auth/password";
import { createSession, getSessionUserByToken } from "@/lib/auth/session";
import { acceptInvitationTx } from "@/lib/auth/onboarding";
import { getTournamentDetail } from "@/lib/db/queries";
import {
  closeSeasonAndStartNextTx,
  completeAcademicCompetitionTx,
  completeTournamentTx,
  confirmMatchResultTx,
  createPlayerTx,
  createStandaloneMatchTx,
  transitionTournamentLifecycleTx,
  updatePlayerTx,
  verifyPlayerHemisTx,
} from "@/lib/db/tournament-ops";
import { LocalPersistentLogoStorage } from "@/lib/storage/logo-storage";
import { GET as serveLogoRoute } from "@/app/api/uploads/banks/[filename]/route";
import type { SessionUser } from "@/types/domain";

const VALID_1X1_PNG = new Uint8Array(
  Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
    "hex"
  )
);

describe("Security Audit Remediation — End-to-End Integration & RLS Suite (Migration 0010)", () => {
  let uploadTmpDir: string;
  let adminActor: SessionUser;
  let organizerActor: SessionUser;
  let managerAActor: SessionUser;

  let seasonId: string;
  let footballId: string;
  let mathId: string;

  let orgAId: string;
  let orgBId: string;
  let orgCId: string;
  let orgDId: string;
  let orgSuspId: string;

  let teamAId: string;
  let teamBId: string;
  let teamCId: string;
  let teamDId: string;
  let teamSuspId: string;

  let roleMap: Map<string, string>;

  beforeAll(async () => {
    uploadTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bsl-sec10-logos-"));
    process.env.BSL_UPLOAD_DIR = uploadTmpDir;
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>(
      "SELECT id, code FROM roles"
    );
    roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

    const discsRes = await query<{ id: string; slug: string }>(
      "SELECT id, slug FROM disciplines"
    );
    const discMap = new Map(discsRes.rows.map((d) => [d.slug, d.id]));
    footballId = discMap.get("football")!;
    mathId = discMap.get("mathematics")!;

    const passHash = hashPassword("SecAudit2026!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('admin.sec10@marra.test', $1, 'Sec10 Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const organizerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('org.sec10@marra.test', $1, 'Sec10 Organizer', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Sec10 Season 2026', 'sec10-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;

    const createOrg = async (name: string, shortName: string, slug: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at, verified_by)
           VALUES ($1, $2, $3, 'UNIVERSITY', 'Tashkent', 'VERIFIED', NOW(), $4) RETURNING id`,
          [name, shortName, slug, adminId]
        )
      ).rows[0]!.id;

    orgAId = await createOrg("Sec Alpha Uni", "SAU", "sec-alpha");
    orgBId = await createOrg("Sec Beta Uni", "SBU", "sec-beta");
    orgCId = await createOrg("Sec Gamma Uni", "SGU", "sec-gamma");
    orgDId = await createOrg("Sec Delta Uni", "SDU", "sec-delta");
    orgSuspId = await createOrg("Sec Suspendable Uni", "SSU", "sec-susp");

    const mgrAId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr.a.sec10@marra.test', $1, 'Sec Manager A', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), orgAId]
      )
    ).rows[0]!.id;

    const createTeam = async (orgId: string, name: string, code: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO teams (organization_id, discipline_id, name, short_code)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [orgId, footballId, name, code]
        )
      ).rows[0]!.id;

    teamAId = await createTeam(orgAId, "Alpha FC", "AFC");
    teamBId = await createTeam(orgBId, "Beta FC", "BFC");
    teamCId = await createTeam(orgCId, "Gamma FC", "GFC");
    teamDId = await createTeam(orgDId, "Delta FC", "DFC");
    teamSuspId = await createTeam(orgSuspId, "Susp FC", "SFC");

    adminActor = {
      id: adminId,
      email: "admin.sec10@marra.test",
      fullName: "Sec10 Admin",
      role: "SUPER_ADMIN",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    organizerActor = {
      id: organizerId,
      email: "org.sec10@marra.test",
      fullName: "Sec10 Organizer",
      role: "ORGANIZER",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };
    managerAActor = {
      id: mgrAId,
      email: "mgr.a.sec10@marra.test",
      fullName: "Sec Manager A",
      role: "ORG_MANAGER",
      organizationId: orgAId,
      bankId: orgAId,
      bankName: "Sec Alpha Uni",
      bankSlug: "sec-alpha",
      bankStatus: "VERIFIED",
    };
  });

  afterAll(async () => {
    delete process.env.BSL_UPLOAD_DIR;
    await closeDb();
    if (uploadTmpDir && fs.existsSync(uploadTmpDir)) {
      fs.rmSync(uploadTmpDir, { recursive: true, force: true });
    }
  });

  it("enforces Migration 0010 RLS on users, user_sessions, seasons, and venues while preserving public organizer display names", async () => {
    // GUEST and ORG_MANAGER cannot dump users or user_sessions or mutate seasons/venues
    const guestUsers = await withTenantTransaction(null, (tx) =>
      tx.query("SELECT id, email, password_hash FROM users")
    );
    expect(guestUsers.rows).toHaveLength(0);

    const guestSessions = await withTenantTransaction(null, (tx) =>
      tx.query("SELECT id, token_hash FROM user_sessions")
    );
    expect(guestSessions.rows).toHaveLength(0);

    const mgrUsers = await withTenantTransaction(managerAActor, (tx) =>
      tx.query<{ id: string }>("SELECT id FROM users")
    );
    // ORG_MANAGER sees ONLY their own user row, never admin/other tenants
    expect(mgrUsers.rows.map((r) => r.id)).toEqual([managerAActor.id]);

    await expect(
      withTenantTransaction(managerAActor, (tx) =>
        tx.query(
          `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
           VALUES ('Rogue Season', 'rogue-2099', 2099, '2099-01-01T00:00:00Z', '2099-12-31T00:00:00Z', FALSE)`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await expect(
      withTenantTransaction(organizerActor, (tx) =>
        tx.query(
          `INSERT INTO venues (name, city, address) VALUES ('Rogue Arena', 'Tashkent', 'Street 1')`
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // Public getTournamentDetail still resolves organizerName via bsl_get_public_staff_name
    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Staff Name Check Cup', 'staff-name-cup', 'KNOCKOUT', 'REGISTRATION_OPEN')
         RETURNING id`,
        [seasonId, footballId, organizerActor.id]
      )
    ).rows[0]!.id;

    const publicDetail = await getTournamentDetail(trnId, null);
    expect(publicDetail?.tournament.organizerName).toBe("Sec10 Organizer");
  });

  it("locks out sessions, invitations, entry approvals, and public logo serving immediately when an organization is suspended", async () => {
    const suspMgrId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('mgr.susp@marra.test', $1, 'Susp Manager', $2, $3, TRUE, NOW()) RETURNING id`,
        [hashPassword("SecAudit2026!"), roleMap.get("ORG_MANAGER"), orgSuspId]
      )
    ).rows[0]!.id;

    const session = await createSession(suspMgrId, { ipAddress: "127.0.0.1" });
    expect((await getSessionUserByToken(session.token))?.id).toBe(suspMgrId);

    // Attach verified logo and verify 200 serving
    const storage = new LocalPersistentLogoStorage(uploadTmpDir);
    const logoFile = `${crypto.randomUUID()}.png`;
    const stored = await storage.put(logoFile, VALID_1X1_PNG, "image/png");
    await query("UPDATE organizations SET logo_url = $2 WHERE id = $1", [
      orgSuspId,
      stored.publicUrl,
    ]);

    const okLogoRes = await serveLogoRoute(
      new Request(`http://localhost/api/uploads/banks/${logoFile}`),
      { params: Promise.resolve({ filename: logoFile }) }
    );
    expect(okLogoRes.status).toBe(200);
    expect(okLogoRes.headers.get("Content-Security-Policy")).toContain(
      "frame-ancestors 'none'"
    );

    // Issue pending invitation + pending tournament entry before suspension
    const inviteRaw = generateSecureToken(24);
    await query(
      `INSERT INTO invitations (email, full_name, role_id, organization_id, token_hash, invited_by, expires_at)
       VALUES ('pending.susp@marra.test', 'Pending Susp', $1, $2, $3, $4, NOW() + INTERVAL '3 days')`,
      [roleMap.get("ORG_MANAGER"), orgSuspId, hashToken(inviteRaw), adminActor.id]
    );

    const trnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Susp Entry Cup', 'susp-entry-cup', 'KNOCKOUT', 'REGISTRATION_OPEN')
         RETURNING id`,
        [seasonId, footballId, organizerActor.id]
      )
    ).rows[0]!.id;

    const pendingEntryId = (
      await query<{ id: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING') RETURNING id`,
        [trnId, teamSuspId, orgSuspId, suspMgrId]
      )
    ).rows[0]!.id;

    // Suspend organization
    await query("UPDATE organizations SET status = 'SUSPENDED' WHERE id = $1", [
      orgSuspId,
    ]);

    // 1) Session lookup immediately rejects suspended ORG_MANAGER even before session row revocation
    expect(await getSessionUserByToken(session.token)).toBeNull();

    // 2) Accepting invitation for suspended organization is blocked (403)
    await expect(
      acceptInvitationTx({ token: inviteRaw, password: "NewPassword2026!" })
    ).rejects.toMatchObject({ statusCode: 403 });

    // 3) Approving tournament entry for suspended organization is blocked at RLS layer!
    await expect(
      withTenantTransaction(organizerActor, (tx) =>
        tx.query(
          "UPDATE tournament_entries SET status = 'APPROVED' WHERE id = $1",
          [pendingEntryId]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    // 4) Logo endpoint stops serving suspended organization's logo (404)
    const suspLogoRes = await serveLogoRoute(
      new Request(`http://localhost/api/uploads/banks/${logoFile}`),
      { params: Promise.resolve({ filename: logoFile }) }
    );
    expect(suspLogoRes.status).toBe(404);
  });

  it("serializes concurrent ELO anti-farm confirmations, blocks amendment ELO bypass, and blocks /placements on ELO/match tournaments", async () => {
    // Create two concurrent rematches between Alpha and Beta -> advisory lock ensures at most 1 gets APPLIED
    const [m1, m2] = await Promise.all([
      createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        matchType: "FRIENDLY",
        isRated: true,
        actor: organizerActor,
      }),
      createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        matchType: "FRIENDLY",
        isRated: true,
        actor: organizerActor,
      }),
    ]);

    const [r1, r2] = await Promise.all([
      confirmMatchResultTx({
        matchId: m1.id,
        homeScore: 2,
        awayScore: 0,
        actor: organizerActor,
      }),
      confirmMatchResultTx({
        matchId: m2.id,
        homeScore: 1,
        awayScore: 0,
        actor: organizerActor,
      }),
    ]);

    const statuses = [r1.ratingStatus, r2.ratingStatus].toSorted();
    expect(statuses).toEqual(["ANTI_FARM_BLOCKED", "APPLIED"]);

    const blockedMatchId =
      r1.ratingStatus === "ANTI_FARM_BLOCKED" ? m1.id : m2.id;

    // Play 2 intervening opponents for BOTH Alpha and Beta (vs Gamma and Delta)
    for (const [h, a] of [
      [teamAId, teamCId],
      [teamAId, teamDId],
      [teamBId, teamCId],
      [teamBId, teamDId],
    ] as const) {
      const m = await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: h,
        awayTeamId: a,
        matchType: "FRIENDLY",
        isRated: true,
        actor: organizerActor,
      });
      const res = await confirmMatchResultTx({
        matchId: m.id,
        homeScore: 1,
        awayScore: 0,
        actor: organizerActor,
      });
      expect(res.ratingStatus).toBe("APPLIED");
    }

    // Amending the earlier ANTI_FARM_BLOCKED match MUST NOT retroactively mint ELO!
    const amendedBlocked = await confirmMatchResultTx({
      matchId: blockedMatchId,
      homeScore: 3,
      awayScore: 1,
      actor: organizerActor,
    });
    expect(amendedBlocked.ratingStatus).toBe("ANTI_FARM_BLOCKED");
    expect(amendedBlocked.eloResult).toBeNull();

    // Direct /placements completion on an ELO tournament MUST be blocked (409)
    const eloTrnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, scoring_mode)
         VALUES ($1, $2, $3, 'ELO Protected Cup', 'elo-protected-cup', 'KNOCKOUT', 'ACTIVE', 'ELO')
         RETURNING id`,
        [seasonId, footballId, organizerActor.id]
      )
    ).rows[0]!.id;

    await expect(
      completeAcademicCompetitionTx({
        tournamentId: eloTrnId,
        placements: [
          { organizationId: orgAId, placement: 1 },
          { organizationId: orgBId, placement: 2 },
        ],
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Standalone match on ACADEMIC NON_ELO discipline MUST be blocked (400)
    await expect(
      createStandaloneMatchTx({
        disciplineId: mathId,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("resets HEMIS verification on fullName/birthYear changes, blocks identity swap in ACTIVE rosters, blocks archived players, and freezes closed seasons", async () => {
    const player = await createPlayerTx({
      teamId: teamAId,
      fullName: "Original Student",
      position: "FORWARD",
      jerseyNumber: 7,
      birthYear: 2003,
      hemisStudentId: "HEMIS-777",
      hemisCertificateUrl: "https://student.hemis.uz/verify/777",
      actor: managerAActor,
    });

    // An organizer checks only players entered in their own tournaments
    await query(
      `WITH cup AS (
         INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'HEMIS Cup', 'hemis-cup-audit', 'KNOCKOUT', 'REGISTRATION_OPEN')
         RETURNING id
       )
       INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
       SELECT $4, $5, id, 'FORWARD', 'ACTIVE' FROM cup`,
      [seasonId, footballId, organizerActor.id, teamAId, player.id]
    );

    const verified = await verifyPlayerHemisTx({
      playerId: player.id,
      verified: true,
      actor: organizerActor,
    });
    expect(verified.hemisVerifiedAt).toBeTruthy();

    // Mutating fullName resets hemis_verified_at to NULL!
    const renamed = await updatePlayerTx({
      playerId: player.id,
      fullName: "Renamed Student",
      actor: managerAActor,
    });
    expect(renamed.hemis_verified_at).toBeNull();

    // Lock player in an APPROVED entry of an ACTIVE tournament -> identity swap blocked (409)!
    const activeTrnId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Locked Roster Cup', 'locked-roster-cup', 'KNOCKOUT', 'ACTIVE')
         RETURNING id`,
        [seasonId, footballId, organizerActor.id]
      )
    ).rows[0]!.id;
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
       VALUES ($1, $2, $3, 'APPROVED'), ($1, $4, $5, 'APPROVED')`,
      [activeTrnId, teamAId, orgAId, teamBId, orgBId]
    );
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
       VALUES ($1, $2, $3, 'FORWARD', 'ACTIVE')`,
      [teamAId, player.id, activeTrnId]
    );

    await expect(
      updatePlayerTx({
        playerId: player.id,
        fullName: "Impersonated Student",
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Soft-archived player cannot be HEMIS-verified (409)
    const archivedPlayer = await createPlayerTx({
      teamId: teamAId,
      fullName: "Archived Student",
      position: "DEFENDER",
      hemisStudentId: "HEMIS-999",
      actor: managerAActor,
    });
    await query("UPDATE players SET is_active = FALSE WHERE id = $1", [
      archivedPlayer.id,
    ]);
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
       VALUES ($1, $2, $3, 'DEFENDER', 'LEFT')`,
      [teamAId, archivedPlayer.id, activeTrnId]
    );
    await expect(
      verifyPlayerHemisTx({
        playerId: archivedPlayer.id,
        verified: true,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    // Schedule unconfirmed match in season 2026, then close season 2026 -> mutations on closed season blocked (409)!
    const staleMatchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, 'FINAL', 'Final', 1, $4, $5, 'SCHEDULED') RETURNING id`,
        [activeTrnId, footballId, seasonId, teamAId, teamBId]
      )
    ).rows[0]!.id;

    await transitionTournamentLifecycleTx({
      tournamentId: activeTrnId,
      action: "ARCHIVE",
      actor: organizerActor,
    });
    // Archived tournament blocks RLS group creation even directly in SQL
    await expect(
      withTenantTransaction(organizerActor, (tx) =>
        tx.query(
          `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count)
           VALUES ($1, 'A', 'Group A', 2)`,
          [activeTrnId]
        )
      )
    ).rejects.toThrow(/row-level security/i);

    await transitionTournamentLifecycleTx({
      tournamentId: activeTrnId,
      action: "RESTORE",
      actor: organizerActor,
    });

    // Close season 2026 and open 2027
    await closeSeasonAndStartNextTx({
      closingSeasonId: seasonId,
      nextSeason: {
        name: "Sec10 Season 2027",
        slug: "sec10-2027",
        year: 2027,
        startsAt: "2027-01-01T00:00:00Z",
        endsAt: "2027-12-31T23:59:59Z",
      },
      actor: adminActor,
    });

    await expect(
      confirmMatchResultTx({
        matchId: staleMatchId,
        homeScore: 2,
        awayScore: 1,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    await expect(
      createStandaloneMatchTx({
        disciplineId: footballId,
        seasonId,
        homeTeamId: teamAId,
        awayTeamId: teamBId,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    await expect(
      completeTournamentTx({
        tournamentId: activeTrnId,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});
