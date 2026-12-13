import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import type { SessionUser } from "@/types/domain";

const actorRef: { current: SessionUser | null } = { current: null };
const deletedFiles: string[] = [];

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...mod,
    requireRole: async () => {
      if (!actorRef.current) throw new Error("no actor");
      return actorRef.current;
    },
  };
});

vi.mock("@/lib/storage/logo-storage", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/lib/storage/logo-storage")>();
  return {
    ...mod,
    getLogoStorage: () => ({
      driver: "local" as const,
      put: async () => ({ filename: "", publicUrl: "" }),
      get: async () => null,
      delete: async (name: string) => {
        deletedFiles.push(name);
      },
    }),
  };
});

const { DELETE, PATCH } = await import("@/app/api/admin/banks/[id]/route");

const TEST_DIR = path.join(process.cwd(), ".data", "test-org-delete-pg");
const LOGO = "/api/uploads/banks/0b5a3c1e-2f4d-4c6b-9a8e-7d1f2e3c4b5a.png";

function del(id: string) {
  return DELETE(
    new Request(`http://localhost/api/admin/banks/${id}`, {
      method: "DELETE",
      headers: { origin: "http://localhost", host: "localhost" },
    }),
    { params: Promise.resolve({ id }) }
  );
}

async function count(sql: string, params: unknown[]): Promise<number> {
  const res = await query<{ n: string }>(`SELECT COUNT(*)::text AS n FROM ${sql}`, params);
  return Number(res.rows[0]!.n);
}

describe("Admin deletes an organization everywhere", () => {
  let roles: Map<string, string>;
  let seasonId: string;
  let disciplineId: string;
  let tournamentId: string;
  let otherOrgId: string;
  let otherTeamId: string;
  let otherManagerId: string;

  async function makeOrg(slug: string) {
    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, logo_url)
         VALUES ($1, $1, $1, 'Tashkent', 'VERIFIED', NOW(), $2) RETURNING id`,
        [slug, LOGO]
      )
    ).rows[0]!.id;
    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active)
         VALUES ($1, $2, 'Manager', $3, $4, TRUE) RETURNING id`,
        [`${slug}@org-delete.example`, hashPassword("TestPass2026!"), roles.get("ORG_MANAGER"), orgId]
      )
    ).rows[0]!.id;
    const teamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, created_by)
         VALUES ($1, $2, $3, 'TM', $4) RETURNING id`,
        [orgId, disciplineId, `${slug} FC`, managerId]
      )
    ).rows[0]!.id;
    await query(
      `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
       VALUES ($1, $2, 'Player One', 'MIDFIELDER', 7, 2003)`,
      [orgId, teamId]
    );
    return { orgId, managerId, teamId };
  }

  async function makeMatch(homeTeamId: string, status: string) {
    return (
      await query<{ id: string }>(
        `INSERT INTO matches (tournament_id, discipline_id, season_id, home_team_id, away_team_id, status)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [tournamentId, disciplineId, seasonId, homeTeamId, otherTeamId, status]
      )
    ).rows[0]!.id;
  }

  beforeAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = TEST_DIR;
    await ensureDbReady();

    const rolesRes = await query<{ id: string; code: string }>("SELECT id, code FROM roles");
    roles = new Map(rolesRes.rows.map((r) => [r.code, r.id]));
    disciplineId = (
      await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")
    ).rows[0]!.id;
    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('Season Del', 'season-del', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
         RETURNING id`
      )
    ).rows[0]!.id;
    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
         VALUES ('admin@org-delete.example', $1, 'Admin', $2, TRUE) RETURNING id`,
        [hashPassword("TestPass2026!"), roles.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;
    actorRef.current = {
      id: adminId,
      email: "admin@org-delete.example",
      fullName: "Admin",
      role: "SUPER_ADMIN",
      organizationId: null,
      bankId: null,
      bankName: null,
      bankSlug: null,
    } as SessionUser;
    tournamentId = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status)
         VALUES ($1, $2, $3, 'Del Cup', 'del-cup', 'LEAGUE', 'ACTIVE') RETURNING id`,
        [seasonId, disciplineId, adminId]
      )
    ).rows[0]!.id;

    const other = await makeOrg("keeper-uni");
    otherOrgId = other.orgId;
    otherTeamId = other.teamId;
    otherManagerId = other.managerId;
  });

  afterAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("removes the organization, its people, teams, unplayed matches, application and files", async () => {
    const { orgId, managerId, teamId } = await makeOrg("gone-uni");
    const matchId = await makeMatch(teamId, "SCHEDULED");
    await query(
      `INSERT INTO match_photos (match_id, image_url, uploaded_by)
       VALUES ($1, '/api/uploads/banks/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f.jpg', $2)`,
      [matchId, managerId]
    );
    await query(
      `INSERT INTO match_challenges (season_id, discipline_id, challenger_org_id, challenger_team_id,
         opponent_org_id, opponent_team_id, proposed_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '3 days', $7)`,
      [seasonId, disciplineId, orgId, teamId, otherOrgId, otherTeamId, managerId]
    );
    await query(
      `INSERT INTO organization_applications (bank_name, short_name, bank_slug, city, description,
         applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status,
         approved_organization_id, approved_user_id)
       VALUES ('gone-uni', 'gone', 'gone-uni', 'Tashkent', 'x', 'A', 'gone-uni@org-delete.example',
         '+998901234567', 'Director', 'x', 'APPROVED', $1, $2)`,
      [orgId, managerId]
    );
    await query(
      `INSERT INTO user_sessions (user_id, token_hash, expires_at)
       VALUES ($1, 'session-hash-gone-uni', NOW() + INTERVAL '1 day')`,
      [managerId]
    );

    const res = await del(orgId);
    expect(res.status).toBe(200);

    expect(await count("organizations WHERE id = $1", [orgId])).toBe(0);
    expect(await count("users WHERE id = $1", [managerId])).toBe(0);
    expect(await count("user_sessions WHERE user_id = $1", [managerId])).toBe(0);
    expect(await count("teams WHERE organization_id = $1", [orgId])).toBe(0);
    expect(await count("players WHERE organization_id = $1", [orgId])).toBe(0);
    expect(await count("matches WHERE id = $1", [matchId])).toBe(0);
    expect(await count("match_photos WHERE match_id = $1", [matchId])).toBe(0);
    expect(await count("match_challenges WHERE challenger_org_id = $1", [orgId])).toBe(0);
    expect(
      await count("organization_applications WHERE applicant_email = $1", [
        "gone-uni@org-delete.example",
      ])
    ).toBe(0);
    expect(deletedFiles).toEqual(
      expect.arrayContaining([
        "0b5a3c1e-2f4d-4c6b-9a8e-7d1f2e3c4b5a.png",
        "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f.jpg",
      ])
    );
    expect(
      await count("audit_logs WHERE action = 'ORGANIZATION_DELETED' AND entity_id = $1", [orgId])
    ).toBe(1);

    // The opponent is untouched.
    expect(await count("organizations WHERE id = $1", [otherOrgId])).toBe(1);
    expect(await count("users WHERE id = $1", [otherManagerId])).toBe(1);
    expect(await count("teams WHERE id = $1", [otherTeamId])).toBe(1);
  });

  it("refuses once its teams have played a match, and changes nothing", async () => {
    const { orgId, managerId, teamId } = await makeOrg("played-uni");
    await makeMatch(teamId, "FINISHED");

    const res = await del(orgId);
    expect(res.status).toBe(409);
    expect(await count("organizations WHERE id = $1", [orgId])).toBe(1);
    expect(await count("users WHERE id = $1", [managerId])).toBe(1);
  });

  it("renames an organization: names change, slug and audit trail kept", async () => {
    const { orgId } = await makeOrg("rename-me");
    const patch = (body: unknown) =>
      PATCH(
        new Request(`http://localhost/api/admin/banks/${orgId}`, {
          method: "PATCH",
          headers: { origin: "http://localhost", host: "localhost", "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id: orgId }) }
      );
    const res = await patch({
      name: "American University of Technology",
      shortName: "AUT",
      nameUz: "",
      shortNameUz: "",
    });
    expect(res.status).toBe(200);
    const row = (
      await query<{ name: string; short_name: string; slug: string; name_uz: string | null }>(
        "SELECT name, short_name, slug, name_uz FROM organizations WHERE id = $1",
        [orgId]
      )
    ).rows[0]!;
    expect(row).toEqual({
      name: "American University of Technology",
      short_name: "AUT",
      slug: "rename-me",
      name_uz: null,
    });
    expect(
      await count("audit_logs WHERE action = 'BANK_RENAMED' AND entity_id = $1", [orgId])
    ).toBe(1);
    expect((await patch({ name: "A", shortName: "AUT" })).status).toBe(400);
  });

  it("returns 404 for an unknown or malformed id", async () => {
    expect((await del("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await del("not-a-uuid")).status).toBe(404);
  });
});
