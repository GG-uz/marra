import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query, withTenantTransaction } from "@/lib/db/client";
import { createStandaloneMatchTx } from "@/lib/db/tournament-ops";
import { resolveScoreDispute, submitScoreReport } from "@/lib/db/score-reports";
import type { SessionUser } from "@/types/domain";

const PHOTO = "/api/uploads/banks/test-photo.jpg";

describe("Friendly matches: both teams report the score (PLAN.md 6.46)", () => {
  let admin: SessionUser;
  let organizer: SessionUser;
  let mgrA: SessionUser;
  let mgrB: SessionUser;
  let mgrC: SessionUser;
  let footballId: string;
  let orgAId: string;
  let orgBId: string;
  let teamA: string;
  let teamB: string;

  const actor = (id: string, role: SessionUser["role"], orgId: string | null): SessionUser => ({
    id,
    email: `${id}@marra.test`,
    fullName: role,
    role,
    organizationId: orgId,
    bankId: orgId,
    bankName: null,
    bankSlug: null,
    bankStatus: orgId ? "VERIFIED" : null,
  });

  const newFriendly = async () =>
    (
      await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: teamA,
        awayTeamId: teamB,
        matchType: "FRIENDLY",
        actor: organizer,
      })
    ).id;

  const matchRow = async (id: string) =>
    (
      await query<{ status: string; home_score: number | null; disputed_at: string | null }>(
        "SELECT status, home_score, disputed_at FROM matches WHERE id = $1",
        [id]
      )
    ).rows[0];

  const footballRating = async (orgId: string) =>
    Number(
      (
        await query<{ rating_m: number }>(
          `SELECT rating_m FROM organization_discipline_ratings
           WHERE organization_id = $1 AND discipline_id = $2`,
          [orgId, footballId]
        )
      ).rows[0]?.rating_m ?? 1000
    );

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const roles = new Map(
      (await query<{ id: string; code: string }>("SELECT id, code FROM roles")).rows.map((r) => [
        r.code,
        r.id,
      ])
    );
    footballId = (await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'"))
      .rows[0]!.id;
    await query(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('S', 's-reports', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)`
    );
    const user = async (email: string, role: string, orgId: string | null) =>
      (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
           VALUES ($1, 'x', $1, $2, $3, TRUE, NOW()) RETURNING id`,
          [email, roles.get(role), orgId]
        )
      ).rows[0]!.id;
    const org = async (slug: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at)
           VALUES ($1, $1, $1, 'UNIVERSITY', 'Tashkent', 'VERIFIED', NOW()) RETURNING id`,
          [slug]
        )
      ).rows[0]!.id;
    const team = async (orgId: string, code: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO teams (organization_id, discipline_id, name, short_code)
           VALUES ($1, $2, $3, $3) RETURNING id`,
          [orgId, footballId, code]
        )
      ).rows[0]!.id;

    orgAId = await org("rep-a");
    orgBId = await org("rep-b");
    const orgCId = await org("rep-c");
    teamA = await team(orgAId, "RPA");
    teamB = await team(orgBId, "RPB");
    admin = actor(await user("admin@rep.test", "SUPER_ADMIN", null), "SUPER_ADMIN", null);
    organizer = actor(await user("org@rep.test", "ORGANIZER", null), "ORGANIZER", null);
    mgrA = actor(await user("a@rep.test", "ORG_MANAGER", orgAId), "ORG_MANAGER", orgAId);
    mgrB = actor(await user("b@rep.test", "ORG_MANAGER", orgBId), "ORG_MANAGER", orgBId);
    mgrC = actor(await user("c@rep.test", "ORG_MANAGER", orgCId), "ORG_MANAGER", orgCId);
  });

  afterAll(async () => {
    await closeDb();
  });

  it("confirms the match when both teams send the same score", async () => {
    const id = await newFriendly();
    const first = await submitScoreReport({ matchId: id, homeScore: 2, awayScore: 1, photoUrl: PHOTO, actor: mgrA });
    expect(first.outcome).toBe("WAITING_FOR_OPPONENT");
    expect((await matchRow(id))?.status).not.toBe("FINISHED");

    // A team sees only its own report.
    const seenByB = await withTenantTransaction(mgrB, (tx) =>
      tx.query("SELECT 1 FROM match_score_reports WHERE match_id = $1", [id])
    );
    expect(seenByB.rows).toHaveLength(0);

    const second = await submitScoreReport({ matchId: id, homeScore: 2, awayScore: 1, photoUrl: PHOTO, actor: mgrB });
    expect(second.outcome).toBe("CONFIRMED");
    expect(await matchRow(id)).toMatchObject({ status: "FINISHED", home_score: 2 });
    expect(await footballRating(orgAId)).toBe(1150);
    expect(await footballRating(orgBId)).toBe(925);

    const audit = await query<{ actor_role: string; after_json: { confirmedVia?: string } }>(
      `SELECT actor_role, after_json FROM audit_logs
       WHERE entity_id = $1 AND action = 'MATCH_RESULT_CONFIRMED'`,
      [id]
    );
    expect(audit.rows[0]).toMatchObject({ actor_role: "ORG_MANAGER", after_json: { confirmedVia: "TEAM_AGREEMENT" } });

    await expect(
      submitScoreReport({ matchId: id, homeScore: 3, awayScore: 1, photoUrl: PHOTO, actor: mgrA })
    ).rejects.toThrow(/already confirmed/);
  });

  it("opens a dispute on different scores; MARRA sets the final score", async () => {
    const before = await footballRating(orgAId);
    const id = await newFriendly();
    await submitScoreReport({ matchId: id, homeScore: 1, awayScore: 0, photoUrl: PHOTO, actor: mgrA });
    const res = await submitScoreReport({ matchId: id, homeScore: 0, awayScore: 1, photoUrl: PHOTO, actor: mgrB });
    expect(res.outcome).toBe("DISPUTED");
    const row = await matchRow(id);
    expect(row?.disputed_at).not.toBeNull();
    expect(row?.status).not.toBe("FINISHED");
    expect(await footballRating(orgAId)).toBe(before);

    await expect(
      submitScoreReport({ matchId: id, homeScore: 1, awayScore: 0, photoUrl: PHOTO, actor: mgrB })
    ).rejects.toThrow(/disputed/);
    await expect(
      resolveScoreDispute({ matchId: id, action: "SET_SCORE", homeScore: 1, awayScore: 1, actor: mgrA })
    ).rejects.toThrow(/super administrator/);

    await resolveScoreDispute({ matchId: id, action: "SET_SCORE", homeScore: 1, awayScore: 1, actor: admin });
    expect(await matchRow(id)).toMatchObject({ status: "FINISHED", home_score: 1 });
  });

  it("MARRA can remove a disputed match completely", async () => {
    const id = await newFriendly();
    await submitScoreReport({ matchId: id, homeScore: 5, awayScore: 0, photoUrl: PHOTO, actor: mgrA });
    await submitScoreReport({ matchId: id, homeScore: 0, awayScore: 5, photoUrl: PHOTO, actor: mgrB });
    await resolveScoreDispute({ matchId: id, action: "REMOVE", actor: admin });
    expect(await matchRow(id)).toBeUndefined();
    const reports = await query("SELECT 1 FROM match_score_reports WHERE match_id = $1", [id]);
    expect(reports.rows).toHaveLength(0);
  });

  it("refuses outsiders, a missing photo and tournament matches", async () => {
    const id = await newFriendly();
    await expect(
      submitScoreReport({ matchId: id, homeScore: 1, awayScore: 0, photoUrl: PHOTO, actor: mgrC })
    ).rejects.toThrow(/does not play/);
    await expect(
      submitScoreReport({ matchId: id, homeScore: 1, awayScore: 0, photoUrl: null, actor: mgrA })
    ).rejects.toThrow(/photo is required/);

    const seasonId = (await query<{ id: string }>("SELECT id FROM seasons WHERE is_active LIMIT 1")).rows[0]!.id;
    const cupId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, scoring_mode, tier, is_rated, max_teams)
         VALUES ($1, $2, $3, 'Cup', 'rep-cup', 'LEAGUE', 'ACTIVE', 'ELO', 'LOCAL', TRUE, 8) RETURNING id`,
        [seasonId, footballId, organizer.id]
      )
    ).rows[0]!.id;
    const cupMatch = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, match_type, is_rated, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, 'GROUP', 'CHAMPIONSHIP', TRUE, 'R1', 1, $4, $5, 'SCHEDULED') RETURNING id`,
        [cupId, footballId, seasonId, teamA, teamB]
      )
    ).rows[0]!.id;
    await expect(
      submitScoreReport({ matchId: cupMatch, homeScore: 1, awayScore: 0, photoUrl: PHOTO, actor: mgrA })
    ).rejects.toThrow(/Only friendly matches/);
  });
});
