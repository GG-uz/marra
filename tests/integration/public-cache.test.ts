import net from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, ensureDbReady, query, withTransaction } from "@/lib/db/client";
import { cachedPublicRead, clearPublicCache, isPublicDataWrite } from "@/lib/db/public-cache";
import { getTournamentDetail, listSeasons } from "@/lib/db/queries";

const addSeason = (slug: string) =>
  [
    `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
     VALUES ($1, $1, 2031, '2031-01-01', '2031-12-31', FALSE)`,
    [slug],
  ] as const;
const slugs = async () => (await listSeasons()).map((s) => s.slug);

describe("public data cache", () => {
  beforeAll(async () => {
    process.env.BSL_PGLITE_DIR = "memory://";
    await closeDb();
    await ensureDbReady();
  }, 60000);
  afterAll(closeDb);
  beforeEach(clearPublicCache);

  it("asks the database once for many simultaneous visitors", async () => {
    const load = vi.fn(async (id: string) => ({ id }));
    const read = cachedPublicRead("once", load);
    const all = await Promise.all(Array.from({ length: 8 }, () => read("a")));
    expect(all).toEqual(Array(8).fill({ id: "a" }));
    expect(load).toHaveBeenCalledTimes(1);
    await read("b");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("gives every caller its own copy", async () => {
    const read = cachedPublicRead("copy", async () => ({ rows: [1, 2] }));
    (await read()).rows.push(3);
    expect((await read()).rows).toEqual([1, 2]);
  });

  it("does not keep errors or empty answers", async () => {
    const load = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce(null)
      .mockResolvedValue("ok");
    const read = cachedPublicRead("errors", load);
    await expect(read()).rejects.toThrow("db down");
    expect(await read()).toBeNull();
    expect(await read()).toBe("ok");
  });

  it("bypasses the cache when the caller must see private data", async () => {
    const load = vi.fn(async (actor: string | null) => actor);
    const read = cachedPublicRead("actor", load, (actor) => actor === null);
    await read("admin");
    await read("admin");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shows a change right after a plain write", async () => {
    await slugs();
    await query(...(addSeason("cache-plain") as unknown as [string, unknown[]]));
    expect(await slugs()).toContain("cache-plain");
  });

  it("shows a change right after a transaction commits, even if it was read before the commit", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((r) => (finish = r));
    const stale = cachedPublicRead("race", vi.fn(async () => Date.now()));
    const tx = withTransaction(async (t) => {
      await t.query(...(addSeason("cache-tx") as unknown as [string, unknown[]]));
      await stale();
      await gate;
    });
    finish();
    await tx;
    expect(await slugs()).toContain("cache-tx");
  });

  it("drops an answer that was still loading when the data changed", async () => {
    let release!: (v: string) => void;
    const load = vi
      .fn<() => Promise<string>>()
      .mockImplementationOnce(() => new Promise((r) => (release = r)))
      .mockResolvedValue("new");
    const read = cachedPublicRead("inflight", load);
    const first = read();
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    clearPublicCache();
    release("old");
    await first;
    expect(await read()).toBe("new");
  });

  it("does not remember unknown tournaments", async () => {
    expect(await getTournamentDetail("no-such-cup")).toBeNull();
  });

  it("tells data changes from reads and session bookkeeping", () => {
    for (const sql of [
      "UPDATE matches SET home_score = 1",
      "  insert into teams (id) values ($1)",
      "DELETE FROM tournaments WHERE id = $1",
      "WITH x AS (UPDATE organizations SET status = 'SUSPENDED' RETURNING id) SELECT * FROM x",
      "SELECT * FROM bsl_accept_match_challenge($1)",
      "INSERT INTO teams (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET name = 'x'",
      "INSERT INTO audit_logs (id) VALUES (1); UPDATE teams SET name = 'x'",
    ])
      expect(isPublicDataWrite(sql), sql).toBe(true);
    for (const sql of [
      "SELECT updated_at FROM matches",
      "SELECT id FROM matches WHERE id = $1 FOR UPDATE",
      "SELECT m.id FROM matches m FOR UPDATE OF m",
      "SELECT public.bsl_get_public_staff_name(t.organizer_id) FROM tournaments t",
      "INSERT INTO user_sessions (id) VALUES ($1)",
      "UPDATE user_sessions SET revoked_at = NOW()",
      "INSERT INTO audit_logs (id) VALUES ($1)",
    ])
      expect(isPublicDataWrite(sql), sql).toBe(false);
  });

  it("gives each database address more than the 250 ms default to answer", () => {
    expect(net.getDefaultAutoSelectFamilyAttemptTimeout()).toBeGreaterThanOrEqual(2000);
  });
});
