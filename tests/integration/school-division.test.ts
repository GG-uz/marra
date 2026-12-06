import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { HttpError } from "@/lib/http";
import { getMatchDetail } from "@/lib/db/queries";
import { createPlayerTx, updatePlayerTx } from "@/lib/db/tournament-ops";
import { createPlayerSchema } from "@/lib/validation/schemas";
import type { SessionUser } from "@/types/domain";

// SCHOOL division rules: pupils are stored as full name + class only, the school
// confirms the parents' consent, and match photos stay off until the school opts in.
describe("SCHOOL division — pupil data and match photo consent", () => {
  let schoolActor: SessionUser;
  let schoolId: string;
  let schoolTeamId: string;
  let matchId: string;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();

    const roles = await query<{ id: string; code: string }>("SELECT id, code FROM roles");
    const roleMap = new Map(roles.rows.map((r) => [r.code, r.id]));
    const footballId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;
    const passHash = hashPassword("SchoolTest2026!");

    const insertOrg = async (name: string, slug: string, type: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at)
           VALUES ($1, $1, $2, $3, 'Tashkent', 'VERIFIED', NOW()) RETURNING id`,
          [name, slug, type]
        )
      ).rows[0]!.id;
    schoolId = await insertOrg("School 1", "school-1", "SCHOOL");
    const otherSchoolId = await insertOrg("School 2", "school-2", "SCHOOL");

    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
         VALUES ('teacher@school.test', $1, 'Teacher', $2, $3, TRUE, NOW()) RETURNING id`,
        [passHash, roleMap.get("ORG_MANAGER"), schoolId]
      )
    ).rows[0]!.id;
    schoolActor = {
      id: managerId,
      email: "teacher@school.test",
      fullName: "Teacher",
      role: "ORG_MANAGER",
      organizationId: schoolId,
      bankId: schoolId,
      bankName: "School 1",
      bankSlug: "school-1",
      bankStatus: "VERIFIED",
    };

    const insertTeam = async (orgId: string, name: string, code: string) =>
      (
        await query<{ id: string }>(
          `INSERT INTO teams (organization_id, discipline_id, name, short_code)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [orgId, footballId, name, code]
        )
      ).rows[0]!.id;
    schoolTeamId = await insertTeam(schoolId, "School 1 FC", "S1");
    const otherTeamId = await insertTeam(otherSchoolId, "School 2 FC", "S2");

    const seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('School Season', 'school-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;
    const tournamentId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, name, slug, format, status, division)
         VALUES ($1, $2, 'School Cup', 'school-cup', 'KNOCKOUT', 'REGISTRATION_OPEN', 'SCHOOL') RETURNING id`,
        [seasonId, footballId]
      )
    ).rows[0]!.id;
    matchId = (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, stage, round_name, match_number, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, 'FINAL', 'Final', 1, $4, $5, 'SCHEDULED') RETURNING id`,
        [tournamentId, footballId, seasonId, schoolTeamId, otherTeamId]
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    await closeDb();
  });

  it("validates the class format", () => {
    const base = { teamId: crypto.randomUUID(), fullName: "Ali Valiyev", position: "FORWARD" };
    expect(createPlayerSchema.safeParse({ ...base, schoolClass: "9А" }).success).toBe(true);
    expect(createPlayerSchema.safeParse({ ...base, schoolClass: "11-B" }).success).toBe(true);
    expect(createPlayerSchema.safeParse({ ...base, schoolClass: "ninth" }).success).toBe(false);
  });

  it("requires a class and the parents' consent for a pupil", async () => {
    const base = {
      teamId: schoolTeamId,
      fullName: "Ali Valiyev",
      position: "FORWARD",
      actor: schoolActor,
    };
    await expect(createPlayerTx({ ...base, guardianConsent: true })).rejects.toBeInstanceOf(
      HttpError
    );
    await expect(createPlayerTx({ ...base, schoolClass: "9А" })).rejects.toBeInstanceOf(
      HttpError
    );
  });

  it("stores only name and class, never birth year or HEMIS", async () => {
    const player = await createPlayerTx({
      teamId: schoolTeamId,
      fullName: "Ali Valiyev",
      position: "FORWARD",
      schoolClass: "9А",
      guardianConsent: true,
      birthYear: 2011,
      hemisStudentId: "12345",
      actor: schoolActor,
    });
    const row = (
      await query<{
        birth_year: number | null;
        hemis_student_id: string | null;
        school_class: string | null;
        guardian_consent_confirmed_at: string | null;
        guardian_consent_confirmed_by: string | null;
      }>(
        `SELECT birth_year, hemis_student_id, school_class,
                guardian_consent_confirmed_at, guardian_consent_confirmed_by
         FROM players WHERE id = $1`,
        [player.id]
      )
    ).rows[0]!;
    expect(row.birth_year).toBeNull();
    expect(row.hemis_student_id).toBeNull();
    expect(row.school_class).toBe("9А");
    expect(row.guardian_consent_confirmed_at).not.toBeNull();
    expect(row.guardian_consent_confirmed_by).toBe(schoolActor.id);

    await updatePlayerTx({
      playerId: player.id,
      schoolClass: "10А",
      birthYear: 2010,
      actor: schoolActor,
    });
    const updated = (
      await query<{ birth_year: number | null; school_class: string | null }>(
        "SELECT birth_year, school_class FROM players WHERE id = $1",
        [player.id]
      )
    ).rows[0]!;
    expect(updated.school_class).toBe("10А");
    expect(updated.birth_year).toBeNull();
  });

  it("blocks match photos until every school in the match opts in", async () => {
    expect((await getMatchDetail(matchId))?.photosBlocked).toBe(true);

    await query("UPDATE organizations SET match_photos_consent_at = NOW() WHERE id = $1", [
      schoolId,
    ]);
    // The opponent school has not opted in yet.
    expect((await getMatchDetail(matchId))?.photosBlocked).toBe(true);

    await query(
      "UPDATE organizations SET match_photos_consent_at = NOW() WHERE type = 'SCHOOL'"
    );
    expect((await getMatchDetail(matchId))?.photosBlocked).toBe(false);
  });
});
