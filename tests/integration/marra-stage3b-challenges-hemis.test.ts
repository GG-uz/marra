import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closeDb,
  ensureDbReady,
  query,
  withTenantTransaction,
} from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { AuthorizationError } from "@/lib/auth/session";
import { listMatchChallenges } from "@/lib/db/queries";
import {
  confirmMatchResultTx,
  createMatchChallengeTx,
  createPlayerTx,
  respondToMatchChallengeTx,
  updatePlayerTx,
  verifyPlayerHemisTx,
} from "@/lib/db/tournament-ops";
import {
  createPlayerSchema,
  updatePlayerSchema,
} from "@/lib/validation/schemas";
import type { SessionUser } from "@/types/domain";

describe("MARRA Stage 3B — University Match Challenges & HEMIS Verification (PGlite + bsl_app_runtime RLS)", () => {
  let organizerActor: SessionUser;
  let managerAActor: SessionUser;
  let managerBActor: SessionUser;
  let managerCActor: SessionUser;

  let footballId: string;
  let volleyballId: string;
  let mathId: string;

  let orgAId: string;
  let orgBId: string;
  let orgCId: string;

  let fbTeamA: string;
  let fbTeamB: string;
  let vbTeamB: string;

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
    mathId = discMap.get("mathematics")!;

    const passHash = hashPassword("MarraStage3b!");

    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('admin.s3b@marra.test', $1, 'MARRA Admin', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;

    const organizerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
         VALUES ('ref.s3b@marra.test', $1, 'MARRA Referee', $2, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORGANIZER")]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('MARRA Season 2026', 'marra-s3b-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)`
    );

    const insertOrg = async (name: string, shortName: string, slug: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at, verified_by)
           VALUES ($1, $2, $3, 'UNIVERSITY', 'Tashkent', 'VERIFIED', NOW(), $4) RETURNING id`,
          [name, shortName, slug, adminId]
        )
      ).rows[0]!.id;

    orgAId = await insertOrg("TEAM University", "TEAM", "team-s3b");
    orgBId = await insertOrg("WIUT Tashkent", "WIUT", "wiut-s3b");
    orgCId = await insertOrg("INHA Tashkent", "INHA", "inha-s3b");

    const insertMgr = async (email: string, fullName: string, orgId: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
           VALUES ($1, $2, $3, $4, $5, TRUE, NOW()) RETURNING id`,
          [email, passHash, fullName, roleMap.get("ORG_MANAGER"), orgId]
        )
      ).rows[0]!.id;

    const mgrAId = await insertMgr("mgr.a@s3b.test", "Manager A", orgAId);
    const mgrBId = await insertMgr("mgr.b@s3b.test", "Manager B", orgBId);
    const mgrCId = await insertMgr("mgr.c@s3b.test", "Manager C", orgCId);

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
    vbTeamB = await insertTeam(orgBId, volleyballId, "WIUT Volley", "WVB");

    organizerActor = {
      id: organizerId,
      email: "ref.s3b@marra.test",
      fullName: "MARRA Referee",
      role: "ORGANIZER",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
      bankStatus: null,
    };

    managerAActor = {
      id: mgrAId,
      email: "mgr.a@s3b.test",
      fullName: "Manager A",
      role: "ORG_MANAGER",
      organizationId: orgAId,
      bankId: orgAId,
      bankName: "TEAM University",
      bankSlug: "team-s3b",
      bankStatus: "VERIFIED",
    };

    managerBActor = {
      id: mgrBId,
      email: "mgr.b@s3b.test",
      fullName: "Manager B",
      role: "ORG_MANAGER",
      organizationId: orgBId,
      bankId: orgBId,
      bankName: "WIUT Tashkent",
      bankSlug: "wiut-s3b",
      bankStatus: "VERIFIED",
    };

    managerCActor = {
      id: mgrCId,
      email: "mgr.c@s3b.test",
      fullName: "Manager C",
      role: "ORG_MANAGER",
      organizationId: orgCId,
      bankId: orgCId,
      bankName: "INHA Tashkent",
      bankSlug: "inha-s3b",
      bankStatus: "VERIFIED",
    };
  });

  afterAll(async () => {
    await closeDb();
  });

  it("1) Challenge create -> opponent accept spawns standalone match -> ORG_MANAGER blocked (403) from confirming score -> ORGANIZER confirms score triggering ELO + rating_ledger", async () => {
    // Negative check: academic discipline cannot host match challenges
    await expect(
      createMatchChallengeTx({
        disciplineId: mathId,
        challengerTeamId: fbTeamA,
        opponentOrgId: orgBId,
        isRated: true,
        proposedAt: "2026-05-10T14:00:00Z",
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Negative check: cannot challenge own organization
    await expect(
      createMatchChallengeTx({
        disciplineId: footballId,
        challengerTeamId: fbTeamA,
        opponentOrgId: orgAId,
        isRated: true,
        proposedAt: "2026-05-10T14:00:00Z",
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // Org A challenges Org B in rated Football
    const challenge = await createMatchChallengeTx({
      disciplineId: footballId,
      challengerTeamId: fbTeamA,
      opponentOrgId: orgBId,
      isRated: true,
      proposedAt: "2026-05-10T14:00:00Z",
      venue: "TEAM Campus Arena",
      note: "Spring inter-university rated clash",
      actor: managerAActor,
    });
    expect(challenge.status).toBe("PENDING");
    expect(challenge.isRated).toBe(true);

    // RLS visibility: Org C sees 0 challenges; Org B sees it in incoming; Organizer sees all
    const orgCList = await listMatchChallenges(managerCActor);
    expect(orgCList.challenges).toHaveLength(0);

    const orgBList = await listMatchChallenges(managerBActor);
    expect(orgBList.incoming.some((c) => c.id === challenge.id)).toBe(true);

    const orgRefList = await listMatchChallenges(organizerActor);
    expect(orgRefList.challenges.some((c) => c.id === challenge.id)).toBe(true);

    // Negative safeguard checks inside bsl_accept_match_challenge:
    // 1) Challenger cannot accept own challenge
    await expect(
      respondToMatchChallengeTx({
        challengeId: challenge.id,
        action: "ACCEPT",
        opponentTeamId: fbTeamB,
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // 2) Opponent cannot accept with wrong discipline team (Volleyball for Football challenge)
    await expect(
      respondToMatchChallengeTx({
        challengeId: challenge.id,
        action: "ACCEPT",
        opponentTeamId: vbTeamB,
        actor: managerBActor,
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    // 3) Opponent cannot accept with another organization's team
    await expect(
      respondToMatchChallengeTx({
        challengeId: challenge.id,
        action: "ACCEPT",
        opponentTeamId: fbTeamA,
        actor: managerBActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // Opponent accepts with valid football team -> atomically creates SCHEDULED standalone match
    const accepted = await respondToMatchChallengeTx({
      challengeId: challenge.id,
      action: "ACCEPT",
      opponentTeamId: fbTeamB,
      actor: managerBActor,
    });
    expect(accepted.status).toBe("ACCEPTED");
    expect(accepted.resultingMatchId).toBeTruthy();

    // Race-condition safeguard: second accept on already accepted challenge fails cleanly (409)
    await expect(
      respondToMatchChallengeTx({
        challengeId: challenge.id,
        action: "ACCEPT",
        opponentTeamId: fbTeamB,
        actor: managerBActor,
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    const matchRes = await query<{
      id: string;
      tournament_id: string | null;
      match_type: string;
      is_rated: boolean;
      status: string;
      home_team_id: string;
      away_team_id: string;
      home_score: number | null;
      away_score: number | null;
    }>(
      `SELECT id, tournament_id, match_type, is_rated, status,
              home_team_id, away_team_id, home_score, away_score
       FROM matches WHERE id = $1`,
      [accepted.resultingMatchId]
    );
    const spawnedMatch = matchRes.rows[0]!;
    expect(spawnedMatch.tournament_id).toBeNull();
    expect(spawnedMatch.match_type).toBe("FRIENDLY");
    expect(spawnedMatch.is_rated).toBe(true);
    expect(spawnedMatch.status).toBe("SCHEDULED");
    expect(spawnedMatch.home_team_id).toBe(fbTeamA);
    expect(spawnedMatch.away_team_id).toBe(fbTeamB);
    expect(spawnedMatch.home_score).toBeNull();
    expect(spawnedMatch.away_score).toBeNull();

    // CRITICAL SECURITY CHECK: ORG_MANAGER (both sides) MUST be blocked (403) from confirming score
    await expect(
      confirmMatchResultTx({
        matchId: spawnedMatch.id,
        homeScore: 5,
        awayScore: 0,
        actor: managerAActor,
      })
    ).rejects.toThrow(AuthorizationError);

    await expect(
      confirmMatchResultTx({
        matchId: spawnedMatch.id,
        homeScore: 0,
        awayScore: 5,
        actor: managerBActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // RLS defense-in-depth check: ORG_MANAGER cannot directly UPDATE matches under bsl_app_runtime
    const directUpdate = await withTenantTransaction(managerAActor, async (tx) => {
      return tx.query(
        "UPDATE matches SET home_score = 9, away_score = 0, status = 'FINISHED' WHERE id = $1 RETURNING id",
        [spawnedMatch.id]
      );
    });
    expect(directUpdate.rows).toHaveLength(0);

    // Challenge matches are scored by the teams, not by an organizer (PLAN.md 6.7)
    await expect(
      confirmMatchResultTx({
        matchId: spawnedMatch.id,
        homeScore: 3,
        awayScore: 1,
        actor: organizerActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // MARRA's admin confirms -> match points (+150 win, -75 loss from 1000) + rating_ledger
    const confirmed = await confirmMatchResultTx({
      matchId: spawnedMatch.id,
      homeScore: 3,
      awayScore: 1,
      actor: { ...organizerActor, role: "SUPER_ADMIN" },
    });
    expect(confirmed.ratingStatus).toBe("APPLIED");
    expect(confirmed.homeDelta).toBe(150);
    expect(confirmed.awayDelta).toBe(-75);
    expect(confirmed.homeRatingAfter).toBe(1150);
    expect(confirmed.awayRatingAfter).toBe(925);

    const ledgerRes = await query<{
      organization_id: string;
      source_type: string;
      delta: number;
      rating_after: number;
    }>(
      `SELECT organization_id, source_type, delta, rating_after
       FROM rating_ledger
       WHERE source_id = $1
       ORDER BY delta DESC`,
      [spawnedMatch.id]
    );
    expect(ledgerRes.rows).toHaveLength(2);
    expect(ledgerRes.rows[0]).toMatchObject({
      organization_id: orgAId,
      source_type: "ELO_MATCH",
      delta: 150,
      rating_after: 1150,
    });
    expect(ledgerRes.rows[1]).toMatchObject({
      organization_id: orgBId,
      source_type: "ELO_MATCH",
      delta: -75,
      rating_after: 925,
    });
  });

  it("2) Challenge DECLINE (opponent) and CANCEL (challenger) enforce strict side ownership", async () => {
    const ch1 = await createMatchChallengeTx({
      disciplineId: footballId,
      challengerTeamId: fbTeamA,
      opponentOrgId: orgBId,
      isRated: false,
      proposedAt: "2026-05-12T16:00:00Z",
      actor: managerAActor,
    });

    // Challenger cannot DECLINE, opponent cannot CANCEL
    await expect(
      respondToMatchChallengeTx({
        challengeId: ch1.id,
        action: "DECLINE",
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      respondToMatchChallengeTx({
        challengeId: ch1.id,
        action: "CANCEL",
        actor: managerBActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    const declined = await respondToMatchChallengeTx({
      challengeId: ch1.id,
      action: "DECLINE",
      actor: managerBActor,
    });
    expect(declined.status).toBe("DECLINED");

    const ch2 = await createMatchChallengeTx({
      disciplineId: footballId,
      challengerTeamId: fbTeamA,
      opponentOrgId: orgBId,
      isRated: true,
      proposedAt: "2026-05-14T16:00:00Z",
      actor: managerAActor,
    });
    const cancelled = await respondToMatchChallengeTx({
      challengeId: ch2.id,
      action: "CANCEL",
      actor: managerAActor,
    });
    expect(cancelled.status).toBe("CANCELLED");
  });

  it("3) HEMIS URL validation & empty-string normalization, ORGANIZER verification, and automatic reset on ORG_MANAGER edit", async () => {
    // Safeguard #3: empty strings normalize cleanly to null; non-https URLs rejected
    const parsedEmpty = createPlayerSchema.parse({
      teamId: fbTeamA,
      fullName: "Blank Hemis Student",
      position: "FORWARD",
      hemisStudentId: "   ",
      hemisCertificateUrl: "",
    });
    expect(parsedEmpty.hemisStudentId).toBeNull();
    expect(parsedEmpty.hemisCertificateUrl).toBeNull();

    const parsedPatchClear = updatePlayerSchema.parse({
      hemisStudentId: "",
      hemisCertificateUrl: "  ",
    });
    expect(parsedPatchClear.hemisStudentId).toBeNull();
    expect(parsedPatchClear.hemisCertificateUrl).toBeNull();

    expect(() =>
      createPlayerSchema.parse({
        teamId: fbTeamA,
        fullName: "Bad URL Student",
        position: "FORWARD",
        hemisCertificateUrl: "http://student.hemis.uz/insecure",
      })
    ).toThrow();

    expect(() =>
      updatePlayerSchema.parse({
        hemisCertificateUrl: "javascript:alert(1)",
      })
    ).toThrow();

    // ORG_MANAGER submits player with valid https:// HEMIS certificate URL
    const createdPlayer = await createPlayerTx({
      teamId: fbTeamA,
      fullName: "Azizbek Karimov",
      position: "MIDFIELDER",
      jerseyNumber: 10,
      birthYear: 2004,
      hemisStudentId: "38122110045",
      hemisCertificateUrl: "https://student.hemis.uz/verify/cert-38122110045",
      actor: managerAActor,
    });
    expect(createdPlayer.hemis_student_id).toBe("38122110045");
    expect(createdPlayer.hemis_certificate_url).toBe(
      "https://student.hemis.uz/verify/cert-38122110045"
    );
    expect(createdPlayer.hemis_verified_at).toBeNull();

    // ORG_MANAGER cannot self-verify HEMIS
    await expect(
      verifyPlayerHemisTx({
        playerId: createdPlayer.id,
        verified: true,
        actor: managerAActor,
      })
    ).rejects.toMatchObject({ statusCode: 403 });

    // An organizer checks only players entered in their own tournaments
    await query(
      `WITH cup AS (
         INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         SELECT id, $1, $2, 'HEMIS Cup', 'hemis-cup-stage3b', 'KNOCKOUT', 'REGISTRATION_OPEN'
         FROM seasons WHERE is_active
         RETURNING id
       )
       INSERT INTO team_rosters (team_id, player_id, tournament_id, position, status)
       SELECT $3, $4, id, 'FORWARD', 'ACTIVE' FROM cup`,
      [footballId, organizerActor.id, fbTeamA, createdPlayer.id]
    );

    // ORGANIZER verifies HEMIS certificate via security-definer function under bsl_app_runtime
    const verifiedRes = await verifyPlayerHemisTx({
      playerId: createdPlayer.id,
      verified: true,
      actor: organizerActor,
    });
    expect(verifiedRes.verified).toBe(true);
    expect(verifiedRes.hemisVerifiedAt).toBeTruthy();
    expect(verifiedRes.hemisVerifiedBy).toBe(organizerActor.id);

    // RLS check: ORGANIZER still cannot tamper with player's name/org directly
    const orgTamper = await withTenantTransaction(organizerActor, async (tx) => {
      return tx.query(
        "UPDATE players SET full_name = 'Tampered Name' WHERE id = $1 RETURNING id",
        [createdPlayer.id]
      );
    });
    expect(orgTamper.rows).toHaveLength(0);

    // Editing a non-HEMIS field (jerseyNumber) MUST preserve hemis_verified_at
    const jerseyEdited = await updatePlayerTx({
      playerId: createdPlayer.id,
      jerseyNumber: 8,
      actor: managerAActor,
    });
    expect(jerseyEdited.jersey_number).toBe(8);
    expect(jerseyEdited.hemis_verified_at).toBeTruthy();
    expect(jerseyEdited.hemis_verified_by).toBe(organizerActor.id);

    // Editing HEMIS certificate URL as ORG_MANAGER MUST automatically reset verification to NULL
    const urlEdited = await updatePlayerTx({
      playerId: createdPlayer.id,
      hemisCertificateUrl: "https://student.hemis.uz/verify/cert-new-999",
      actor: managerAActor,
    });
    expect(urlEdited.hemis_certificate_url).toBe(
      "https://student.hemis.uz/verify/cert-new-999"
    );
    expect(urlEdited.hemis_verified_at).toBeNull();
    expect(urlEdited.hemis_verified_by).toBeNull();

    // Re-verify then clear HEMIS URL using normalized empty string -> resets cleanly without error
    await verifyPlayerHemisTx({
      playerId: createdPlayer.id,
      verified: true,
      actor: organizerActor,
    });
    const clearedInput = updatePlayerSchema.parse({
      hemisCertificateUrl: "",
    });
    const urlCleared = await updatePlayerTx({
      playerId: createdPlayer.id,
      hemisCertificateUrl: clearedInput.hemisCertificateUrl,
      actor: managerAActor,
    });
    expect(urlCleared.hemis_certificate_url).toBeNull();
    expect(urlCleared.hemis_verified_at).toBeNull();
    expect(urlCleared.hemis_verified_by).toBeNull();

    // Audit log recorded PLAYER_HEMIS_VERIFIED and PLAYER_UPDATED with hemisVerificationReset
    const auditRes = await query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE entity_id = $1 ORDER BY created_at ASC`,
      [createdPlayer.id]
    );
    const actions = auditRes.rows.map((r) => r.action);
    expect(actions).toContain("PLAYER_REGISTERED");
    expect(actions).toContain("PLAYER_HEMIS_VERIFIED");
    expect(actions).toContain("PLAYER_UPDATED");
  });
});
