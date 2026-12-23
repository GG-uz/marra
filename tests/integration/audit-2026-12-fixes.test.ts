import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { createStandaloneMatchTx, verifyPlayerHemisTx } from "@/lib/db/tournament-ops";
import { submitScoreReport } from "@/lib/db/score-reports";
import { getMatchDetail } from "@/lib/db/queries";
import { getLogoStorage } from "@/lib/storage/logo-storage";
import type { SessionUser } from "@/types/domain";

// Fixes from the security audit of 2026-12-22, through the real route handlers.
// Only the cookie jar is replaced, so sessions and role checks run for real.
const jar = vi.hoisted(() => ({ token: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && jar.token ? { name, value: jar.token } : undefined,
  }),
  headers: async () => new Headers(),
}));

const { GET: GET_FILE } = await import("@/app/api/uploads/banks/[filename]/route");
const { GET: GET_TEAMS, POST: CREATE_TEAM } = await import("@/app/api/teams/route");
const { GET: GET_PLAYERS } = await import("@/app/api/players/route");
const { POST: SET_RESULT } = await import("@/app/api/matches/[id]/result/route");
const { PATCH: SET_STATUS } = await import("@/app/api/matches/[id]/status/route");
const { POST: ADD_EVENT } = await import("@/app/api/matches/[id]/events/route");

const UPLOAD_DIR = path.join(process.cwd(), ".data", "test-audit-uploads");
const ORIGIN = "http://localhost";

type OrgKey = "uniA" | "uniB" | "schoolA" | "schoolB";
type UserKey = "admin" | "organizer" | "managerA" | "managerB" | "teacher";

describe("Security audit 2026-12-22 fixes", () => {
  const orgs = {} as Record<OrgKey, string>;
  const teams = {} as Record<OrgKey, string>;
  const users = {} as Record<UserKey, SessionUser>;
  let footballId: string;
  let seasonId: string;

  const insertId = async (sql: string, params: unknown[] = []) =>
    (await query<{ id: string }>(`${sql} RETURNING id`, params)).rows[0]!.id;

  const signIn = async (who: UserKey | null) => {
    jar.token = who ? (await createSession(users[who].id)).token : null;
  };

  const send = (method: string, url: string, body: unknown) =>
    new Request(`${ORIGIN}${url}`, {
      method,
      headers: { origin: ORIGIN, host: "localhost", "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  const newMatch = async (home: OrgKey, away: OrgKey) =>
    (
      await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: teams[home],
        awayTeamId: teams[away],
        matchType: "FRIENDLY",
        actor: users.organizer,
      })
    ).id;

  const storeImage = async () =>
    getLogoStorage().put(
      `${crypto.randomUUID()}.jpg`,
      new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
      "image/jpeg"
    );

  const openFile = (filename: string) =>
    GET_FILE(new Request(`${ORIGIN}/api/uploads/banks/${filename}`), {
      params: Promise.resolve({ filename }),
    });

  const addMatchPhoto = async (matchId: string) => {
    const file = await storeImage();
    await query("INSERT INTO match_photos (match_id, image_url, uploaded_by) VALUES ($1, $2, $3)", [
      matchId,
      file.publicUrl,
      users.admin.id,
    ]);
    return file;
  };

  const setPhotoConsent = (org: OrgKey, allowed: boolean) =>
    query(
      `UPDATE organizations SET match_photos_consent_at = ${allowed ? "NOW()" : "NULL"} WHERE id = $1`,
      [orgs[org]]
    );

  const matchState = async (id: string) =>
    (
      await query<{ status: string; home_score: number | null }>(
        "SELECT status, home_score FROM matches WHERE id = $1",
        [id]
      )
    ).rows[0]!;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.BSL_RUNTIME_DATABASE_URL;
    delete process.env.BSL_STORAGE_DRIVER;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    process.env.BSL_PGLITE_DIR = "memory://";
    process.env.BSL_UPLOAD_DIR = UPLOAD_DIR;
    await closeDb();
    await ensureDbReady();

    footballId = (await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'"))
      .rows[0]!.id;
    seasonId = await insertId(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('Audit', 'audit', 2026, '2026-01-01', '2026-12-31T23:59:59Z', TRUE)`
    );

    for (const [key, type] of [
      ["uniA", "UNIVERSITY"],
      ["uniB", "UNIVERSITY"],
      ["schoolA", "SCHOOL"],
      ["schoolB", "SCHOOL"],
    ] as const) {
      orgs[key] = await insertId(
        `INSERT INTO organizations (name, short_name, slug, type, city, status, verified_at)
         VALUES ($1, $1, LOWER($1), $2, 'Tashkent', 'VERIFIED', NOW())`,
        [key, type]
      );
      teams[key] = await insertId(
        "INSERT INTO teams (organization_id, discipline_id, name, short_code) VALUES ($1, $2, $3, $4)",
        [orgs[key], footballId, key, key.slice(0, 6).toUpperCase()]
      );
    }

    for (const [key, role, org] of [
      ["admin", "SUPER_ADMIN", null],
      ["organizer", "ORGANIZER", null],
      ["managerA", "ORG_MANAGER", "uniA"],
      ["managerB", "ORG_MANAGER", "uniB"],
      ["teacher", "ORG_MANAGER", "schoolA"],
    ] as const) {
      const orgId = org ? orgs[org] : null;
      const email = `${key.toLowerCase()}@audit.example`;
      const id = await insertId(
        `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active)
         VALUES ($1, 'x', $2, (SELECT id FROM roles WHERE code = $3), $4, TRUE)`,
        [email, key, role, orgId]
      );
      users[key] = {
        id,
        email,
        fullName: key,
        role,
        organizationId: orgId,
        bankId: orgId,
        bankName: null,
        bankSlug: null,
        bankStatus: orgId ? "VERIFIED" : null,
      };
    }
  });

  afterAll(async () => {
    await closeDb();
    fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  });

  describe("match photos of schools", () => {
    it("opens the photo while both schools allow it, without shared caching or indexing", async () => {
      await setPhotoConsent("schoolA", true);
      await setPhotoConsent("schoolB", true);
      const file = await addMatchPhoto(await newMatch("schoolA", "schoolB"));
      const res = await openFile(file.filename);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
    });

    it("closes the direct link and hides the address once a school withdraws consent", async () => {
      await setPhotoConsent("schoolA", true);
      await setPhotoConsent("schoolB", true);
      const matchId = await newMatch("schoolA", "schoolB");
      const file = await addMatchPhoto(matchId);
      await setPhotoConsent("schoolA", false);

      expect((await openFile(file.filename)).status).toBe(404);
      const detail = (await getMatchDetail(matchId))!;
      expect(detail.photosBlocked).toBe(true);
      expect(detail.photos).toHaveLength(1); // staff still need its id to delete it
      expect(JSON.stringify(detail)).not.toContain(file.filename);
    });

    it("stays closed when the school that withdrew consent is also suspended", async () => {
      await setPhotoConsent("schoolA", false);
      await setPhotoConsent("schoolB", true);
      const file = await addMatchPhoto(await newMatch("schoolA", "schoolB"));
      await query("UPDATE organizations SET status = 'SUSPENDED' WHERE id = $1", [orgs.schoolA]);
      try {
        expect((await openFile(file.filename)).status).toBe(404);
      } finally {
        await query("UPDATE organizations SET status = 'VERIFIED' WHERE id = $1", [orgs.schoolA]);
      }
    });

    it("keeps university match photos open to everyone", async () => {
      const matchId = await newMatch("uniA", "uniB");
      const file = await addMatchPhoto(matchId);
      expect((await openFile(file.filename)).status).toBe(200);
      expect((await getMatchDetail(matchId))!.photos[0]!.imageUrl).toBe(file.publicUrl);
    });
  });

  describe("score dispute", () => {
    const openDispute = async (photoUrl: string) => {
      const matchId = await newMatch("uniA", "uniB");
      await submitScoreReport({ matchId, homeScore: 0, awayScore: 3, photoUrl, actor: users.managerA });
      const second = await submitScoreReport({
        matchId,
        homeScore: 3,
        awayScore: 0,
        photoUrl,
        actor: users.managerB,
      });
      expect(second.outcome).toBe("DISPUTED");
      return matchId;
    };

    it("shows the report photo to a super admin only, never cached", async () => {
      const file = await storeImage();
      await openDispute(file.publicUrl);

      await signIn("admin");
      const res = await openFile(file.filename);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");

      for (const who of ["organizer", "managerA", null] as const) {
        await signIn(who);
        expect((await openFile(file.filename)).status).toBe(404);
      }
    });

    it("refuses an organizer's score, status and events in a disputed match", async () => {
      const matchId = await openDispute("/api/uploads/banks/x.jpg");
      await signIn("organizer");
      const score = send("POST", `/api/matches/${matchId}/result`, { homeScore: 50, awayScore: 0 });
      expect((await SET_RESULT(score, params(matchId))).status).toBe(403);
      const status = send("PATCH", `/api/matches/${matchId}/status`, { status: "CANCELLED" });
      expect((await SET_STATUS(status, params(matchId))).status).toBe(403);
      const event = send("POST", `/api/matches/${matchId}/events`, {
        teamId: teams.uniA,
        eventType: "GOAL",
        minute: 10,
      });
      expect((await ADD_EVENT(event, params(matchId))).status).toBe(403);
      expect(await matchState(matchId)).toEqual({ status: "SCHEDULED", home_score: null });
    });

    it("refuses an organizer's score in a match that came from a challenge", async () => {
      const matchId = await newMatch("uniA", "uniB");
      await query(
        `INSERT INTO match_challenges
           (season_id, discipline_id, challenger_org_id, challenger_team_id,
            opponent_org_id, opponent_team_id, proposed_at, status, created_by, resulting_match_id)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), 'ACCEPTED', $7, $8)`,
        [
          seasonId,
          footballId,
          orgs.uniA,
          teams.uniA,
          orgs.uniB,
          teams.uniB,
          users.managerA.id,
          matchId,
        ]
      );
      await signIn("organizer");
      const score = send("POST", `/api/matches/${matchId}/result`, { homeScore: 50, awayScore: 0 });
      expect((await SET_RESULT(score, params(matchId))).status).toBe(403);
      expect(await matchState(matchId)).toEqual({ status: "SCHEDULED", home_score: null });
    });
  });

  describe("personal data", () => {
    it("does not store a captain or coach name for a school team", async () => {
      await signIn("teacher");
      const res = await CREATE_TEAM(
        send("POST", "/api/teams", {
          sportSlug: "football",
          name: "School Two",
          shortCode: "SC2",
          captainName: "Pupil Without Consent",
          coachName: "Some Coach",
        })
      );
      expect(res.status).toBe(201);
      const { team } = (await res.json()) as { team: { id: string } };
      const row = (
        await query("SELECT captain_name, coach_name FROM teams WHERE id = $1", [team.id])
      ).rows[0];
      expect(row).toEqual({ captain_name: null, coach_name: null });
    });

    it("keeps personal names out of the public team list", async () => {
      await query("UPDATE teams SET captain_name = 'Private Name' WHERE id = $1", [teams.uniA]);
      await signIn(null);
      const body = await (await GET_TEAMS(new Request(`${ORIGIN}/api/teams`))).text();
      expect(body).toContain(teams.uniA);
      expect(body).not.toContain("Private Name");
    });

    it("shows an organizer only the players entered in their own tournaments", async () => {
      const addPlayer = (org: OrgKey, name: string) =>
        insertId(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position)
           VALUES ($1, $2, $3, 'FORWARD')`,
          [orgs[org], teams[org], name]
        );
      const entered = await addPlayer("uniA", "Entered Player");
      await addPlayer("schoolA", "Pupil Elsewhere");
      const tournamentId = await insertId(
        `INSERT INTO tournaments (season_id, discipline_id, name, slug, status, organizer_id, starts_at, ends_at)
         VALUES ($1, $2, 'Audit Cup', 'audit-cup', 'REGISTRATION_OPEN', $3, '2026-05-01', '2026-06-01')`,
        [seasonId, footballId, users.organizer.id]
      );
      await query(
        "INSERT INTO team_rosters (team_id, player_id, tournament_id) VALUES ($1, $2, $3)",
        [teams.uniA, entered, tournamentId]
      );

      const names = async (who: UserKey) => {
        await signIn(who);
        const res = await GET_PLAYERS(new Request(`${ORIGIN}/api/players`));
        const body = (await res.json()) as { players: { full_name: string }[] };
        return body.players.map((p) => p.full_name).sort();
      };
      expect(await names("organizer")).toEqual(["Entered Player"]);
      expect(await names("admin")).toEqual(["Entered Player", "Pupil Elsewhere"]);

      // The same limit applies to confirming a student's HEMIS certificate.
      const outsider = await addPlayer("uniB", "Student Elsewhere");
      await query("UPDATE players SET hemis_student_id = '381' || LEFT(id::text, 8)");
      const verify = (playerId: string, who: UserKey) =>
        verifyPlayerHemisTx({ playerId, verified: true, actor: users[who] });
      await expect(verify(outsider, "organizer")).rejects.toMatchObject({ statusCode: 403 });
      expect((await verify(entered, "organizer")).verified).toBe(true);
      expect((await verify(outsider, "admin")).verified).toBe(true);
    });
  });
});
