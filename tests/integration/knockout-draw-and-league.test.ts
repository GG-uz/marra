import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { completeTournamentTx, confirmMatchResultTx } from "@/lib/db/tournament-ops";
import type { SessionUser } from "@/types/domain";

const actorRef: { current: SessionUser | null } = { current: null };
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

const { POST: drawRoute } = await import("@/app/api/tournaments/[id]/draw/route");
const { POST: createMatchRoute } = await import("@/app/api/tournaments/[id]/matches/route");
const { PATCH: patchTournament } = await import("@/app/api/tournaments/[id]/route");

const TEST_DIR = path.join(process.cwd(), ".data", "test-knockout-draw-pg");
const req = (url: string, method: string, body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { origin: "http://localhost", host: "localhost", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("Knockout draw by lot, 8-team minimum, automatic league table", () => {
  let admin: SessionUser;
  let seasonId: string;
  let disciplineId: string;
  const teamIds: string[] = [];

  async function makeTournament(format: string, teams: number) {
    const id = (
      await query<{ id: string }>(
        `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status, division)
         VALUES ($1, $2, $3, $4, $4, $5, 'REGISTRATION_CLOSED', 'UNIVERSITY') RETURNING id`,
        [seasonId, disciplineId, admin.id, `t-${format}-${teams}-${Date.now()}`, format]
      )
    ).rows[0]!.id;
    for (const teamId of teamIds.slice(0, teams)) {
      await query(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, status)
         SELECT $1, t.id, t.organization_id, 'APPROVED' FROM teams t WHERE t.id = $2`,
        [id, teamId]
      );
    }
    return id;
  }

  beforeAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = TEST_DIR;
    await ensureDbReady();
    const roles = new Map(
      (await query<{ id: string; code: string }>("SELECT id, code FROM roles")).rows.map((r) => [r.code, r.id])
    );
    disciplineId = (await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")).rows[0]!.id;
    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('S', 's-draw', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;
    const adminId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
         VALUES ('admin@draw.example', $1, 'Admin', $2, TRUE) RETURNING id`,
        [hashPassword("TestPass2026!"), roles.get("SUPER_ADMIN")]
      )
    ).rows[0]!.id;
    admin = { id: adminId, email: "admin@draw.example", fullName: "Admin", role: "SUPER_ADMIN", organizationId: null, bankId: null, bankName: null, bankSlug: null } as SessionUser;
    actorRef.current = admin;
    for (let i = 1; i <= 12; i += 1) {
      const orgId = (
        await query<{ id: string }>(
          `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, type)
           VALUES ($1, $1, $1, 'Tashkent', 'VERIFIED', NOW(), 'UNIVERSITY') RETURNING id`,
          [`uni-${i}`]
        )
      ).rows[0]!.id;
      teamIds.push(
        (
          await query<{ id: string }>(
            `INSERT INTO teams (organization_id, discipline_id, name, short_code)
             VALUES ($1, $2, $3, 'FC') RETURNING id`,
            [orgId, disciplineId, `Team ${i}`]
          )
        ).rows[0]!.id
      );
    }
  });

  afterAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("12 teams: draws 4 play-in matches and the bracket to the final, once", async () => {
    const tid = await makeTournament("KNOCKOUT", 12);
    const res = await drawRoute(req(`/api/tournaments/${tid}/draw`, "POST"), { params: Promise.resolve({ id: tid }) });
    expect(res.status).toBe(201);
    const stages = (
      await query<{ stage: string; n: string }>(
        "SELECT stage, COUNT(*)::text AS n FROM matches WHERE tournament_id = $1 GROUP BY stage",
        [tid]
      )
    ).rows;
    expect(Object.fromEntries(stages.map((r) => [r.stage, Number(r.n)]))).toEqual({
      PLAY_IN: 4,
      QUARTERFINAL: 4,
      SEMIFINAL: 2,
      FINAL: 1,
      THIRD_PLACE: 1,
    });
    // Every play-in match leads into a quarterfinal slot.
    const unlinked = await query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM matches WHERE tournament_id = $1 AND stage = 'PLAY_IN' AND next_match_id IS NULL",
      [tid]
    );
    expect(Number(unlinked.rows[0]!.n)).toBe(0);

    // A play-in winner moves into the quarterfinal by itself.
    const playIn = (
      await query<{ id: string; home_team_id: string; next_match_id: string; next_match_slot: string }>(
        "SELECT id, home_team_id, next_match_id, next_match_slot FROM matches WHERE tournament_id = $1 AND stage = 'PLAY_IN' LIMIT 1",
        [tid]
      )
    ).rows[0]!;
    await confirmMatchResultTx({ matchId: playIn.id, homeScore: 2, awayScore: 0, refereeName: "Иван Петров", actor: admin });
    const qf = (
      await query<{ home_team_id: string | null; away_team_id: string | null }>(
        "SELECT home_team_id, away_team_id FROM matches WHERE id = $1",
        [playIn.next_match_id]
      )
    ).rows[0]!;
    expect(playIn.next_match_slot === "HOME" ? qf.home_team_id : qf.away_team_id).toBe(playIn.home_team_id);
    const ref = await query<{ referee_name: string }>("SELECT referee_name FROM matches WHERE id = $1", [playIn.id]);
    expect(ref.rows[0]!.referee_name).toBe("Иван Петров");

    const again = await drawRoute(req(`/api/tournaments/${tid}/draw`, "POST"), { params: Promise.resolve({ id: tid }) });
    expect(again.status).toBe(409);
  });

  it("fewer than 8 approved teams: no draw and the tournament cannot start", async () => {
    const tid = await makeTournament("KNOCKOUT", 7);
    const draw = await drawRoute(req(`/api/tournaments/${tid}/draw`, "POST"), { params: Promise.resolve({ id: tid }) });
    expect(draw.status).toBe(409);
    const start = await patchTournament(req(`/api/tournaments/${tid}`, "PATCH", { status: "ACTIVE" }), { params: Promise.resolve({ id: tid }) });
    expect(start.status).toBe(409);
    const tid8 = await makeTournament("KNOCKOUT", 8);
    const ok = await patchTournament(req(`/api/tournaments/${tid8}`, "PATCH", { status: "ACTIVE" }), { params: Promise.resolve({ id: tid8 }) });
    expect(ok.status).toBe(200);
  });

  it("league: matches land in the automatic table and completing crowns the leader", async () => {
    const tid = await makeTournament("LEAGUE", 8);
    const ids = teamIds.slice(0, 3);
    const results: [number, number, number, number][] = [
      [0, 1, 2, 1],
      [1, 2, 0, 0],
      [2, 0, 1, 3],
    ];
    // Other approved teams must play too; keep it to a 3-team round for the check.
    await query(
      "UPDATE tournament_entries SET status = 'WITHDRAWN' WHERE tournament_id = $1 AND NOT (team_id = ANY($2::uuid[]))",
      [tid, ids]
    );
    for (const [h, a, hs, as] of results) {
      const res = await createMatchRoute(
        req(`/api/tournaments/${tid}/matches`, "POST", {
          stage: "GROUP",
          roundName: "Round 1",
          matchNumber: 1,
          homeTeamId: ids[h],
          awayTeamId: ids[a],
        }),
        { params: Promise.resolve({ id: tid }) }
      );
      expect(res.status).toBe(201);
      const { match } = (await res.json()) as { match: { id: string } };
      await confirmMatchResultTx({ matchId: match.id, homeScore: hs, awayScore: as, actor: admin });
    }
    const orphan = await query<{ n: string }>(
      "SELECT COUNT(*)::text AS n FROM matches WHERE tournament_id = $1 AND group_id IS NULL",
      [tid]
    );
    expect(Number(orphan.rows[0]!.n)).toBe(0);
    await query("UPDATE tournaments SET status = 'ACTIVE' WHERE id = $1", [tid]);
    const done = await completeTournamentTx({ tournamentId: tid, actor: admin });
    // Team 1 beat team 2 (2:1) and team 3 (3:1 away) → 6 points, the champion.
    expect(done.championTeamId).toBe(ids[0]);
  });

  it("league with no played match in the table cannot be completed", async () => {
    const tid = await makeTournament("LEAGUE", 8);
    await query("UPDATE tournaments SET status = 'ACTIVE' WHERE id = $1", [tid]);
    await expect(completeTournamentTx({ tournamentId: tid, actor: admin })).rejects.toThrow();
  });
});
