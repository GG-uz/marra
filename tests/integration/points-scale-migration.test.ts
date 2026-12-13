import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query, withTransaction } from "@/lib/db/client";
import { matchPoints } from "@/lib/domain/elo-engine";

const TEST_DIR = path.join(process.cwd(), ".data", "test-points-scale-pg");
const MIGRATION = fs.readFileSync(
  path.join(process.cwd(), "supabase", "migrations", "0018_marra_points_scale.sql"),
  "utf8"
);

describe("0018: MARRA points scale migration", () => {
  let seasonId: string;
  let disciplineId: string;
  const orgs: string[] = [];

  beforeAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
    process.env.BSL_PGLITE_DIR = TEST_DIR;
    await ensureDbReady();
    disciplineId = (await query<{ id: string }>("SELECT id FROM disciplines WHERE slug = 'football'")).rows[0]!.id;
    seasonId = (
      await query<{ id: string }>(
        `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
         VALUES ('S', 's-points', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE) RETURNING id`
      )
    ).rows[0]!.id;
    for (const name of ["pts-a", "pts-b", "pts-c"]) {
      orgs.push(
        (
          await query<{ id: string }>(
            `INSERT INTO organizations (name, short_name, slug, city, status, verified_at, type)
             VALUES ($1, $1, $1, 'Tashkent', 'VERIFIED', NOW(), 'UNIVERSITY') RETURNING id`,
            [name]
          )
        ).rows[0]!.id
      );
    }
  });

  afterAll(async () => {
    await closeDb();
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("scores exactly like the site's code", async () => {
    const ratings = [1000, 1500, 2000, 2300, 3999, 4001, 5200, 7001, 8800, 9001, 9900];
    for (const self of ratings) {
      for (const opp of ratings) {
        for (const result of ["WIN", "DRAW", "LOSS"] as const) {
          const sql = await query<{ p: number }>("SELECT public.marra_match_points($1, $2, $3) AS p", [
            self,
            opp,
            result,
          ]);
          expect(Number(sql.rows[0]!.p), `${self} vs ${opp} ${result}`).toBe(matchPoints(self, opp, result));
        }
      }
    }
  });

  it("re-scores old Elo matches oldest first, keeps the old numbers, and is safe to run twice", async () => {
    const [a, b, c] = orgs as [string, string, string];
    // Old Elo history: A beat B, A beat C, C beat A (later corrected to a draw).
    const matches: [string, string, string][] = [
      [a, b, "HOME_WIN"],
      [a, c, "HOME_WIN"],
      [c, a, "HOME_WIN"],
    ];
    const matchIds: string[] = [];
    let t = Date.parse("2026-03-01T10:00:00Z");
    for (const [home, away, outcome] of matches) {
      const id = (await query<{ id: string }>("SELECT gen_random_uuid() AS id")).rows[0]!.id;
      matchIds.push(id);
      for (const [org, opp, side, delta] of [
        [home, away, "HOME", 16],
        [away, home, "AWAY", -8],
      ] as const) {
        await query(
          `INSERT INTO rating_ledger (season_id, organization_id, discipline_id, source_type, source_id,
             rating_before, delta, rating_after, meta_json, created_at)
           VALUES ($1, $2, $3, 'ELO_MATCH', $4, 1000, $5, 1000 + $5, $6::jsonb, $7)`,
          [
            seasonId,
            org,
            disciplineId,
            id,
            delta,
            JSON.stringify({ side, outcome, opponentOrganizationId: opp, matchType: "FRIENDLY" }),
            new Date((t += 1000)).toISOString(),
          ]
        );
      }
    }
    // The third match was corrected to a draw.
    await query(
      `INSERT INTO rating_ledger (season_id, organization_id, discipline_id, source_type, source_id,
         rating_before, delta, rating_after, meta_json, created_at)
       VALUES ($1, $2, $3, 'MANUAL_ADJUSTMENT', $4, 1008, 4, 1012, $5::jsonb, $6)`,
      [
        seasonId,
        c,
        disciplineId,
        matchIds[2],
        JSON.stringify({ reason: "MATCH_RESULT_CORRECTION", side: "HOME", outcome: "DRAW" }),
        new Date((t += 1000)).toISOString(),
      ]
    );
    for (const org of orgs) {
      await query(
        `INSERT INTO organization_discipline_ratings (season_id, organization_id, discipline_id, rating_m, peak_rating_m)
         VALUES ($1, $2, $3, 1010, 1020)`,
        [seasonId, org, disciplineId]
      );
    }

    const rating = async (org: string) =>
      Number(
        (
          await query<{ rating_m: number }>(
            "SELECT rating_m FROM organization_discipline_ratings WHERE organization_id = $1",
            [org]
          )
        ).rows[0]!.rating_m
      );

    // Expected, replaying with the site's formula.
    let ra = 2000;
    let rb = 2000;
    let rc = 2000;
    let pa = matchPoints(ra, rb, "WIN");
    const pb = matchPoints(rb, ra, "LOSS");
    ra += pa;
    rb += pb;
    pa = matchPoints(ra, rc, "WIN");
    let pc = matchPoints(rc, ra, "LOSS");
    ra += pa;
    rc += pc;
    pc = matchPoints(rc, ra, "DRAW");
    pa = matchPoints(ra, rc, "DRAW");
    rc += pc;
    ra += pa;

    for (let run = 0; run < 2; run += 1) {
      await withTransaction((tx) => tx.exec(MIGRATION));
      expect(await rating(a)).toBe(ra);
      expect(await rating(b)).toBe(rb);
      expect(await rating(c)).toBe(rc);
    }

    const ledger = await query<{ delta: number; rating_after: number; legacy: { delta: number } | null; source_type: string }>(
      `SELECT delta, rating_after, meta_json->'legacy' AS legacy, source_type
       FROM rating_ledger WHERE organization_id = $1 ORDER BY created_at`,
      [c]
    );
    expect(ledger.rows.map((r) => Number(r.rating_after)).at(-1)).toBe(rc);
    // The correction row is folded into the match row: it moves nothing now.
    expect(Number(ledger.rows.find((r) => r.source_type === "MANUAL_ADJUSTMENT")!.delta)).toBe(0);
    // The old Elo numbers stay in the row for the record, even after a second run.
    expect(ledger.rows[0]!.legacy).toMatchObject({ delta: -8 });
  });
});
