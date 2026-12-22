/**
 * Read-only check: which SQL migrations in supabase/migrations are not yet
 * applied to the database at MIGRATION_DATABASE_URL (or DATABASE_URL).
 *
 *   MIGRATION_DATABASE_URL="postgres://..." npm run db:status
 *
 * It only reads `schema_migrations` inside a READ ONLY transaction; it never
 * changes the schema or data. Exit code 0 = up to date, 2 = migrations pending.
 */
import fs from "node:fs";
import path from "node:path";
import { Client } from "pg";

async function main() {
  const url =
    process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
  if (!url) {
    console.error(
      "[MARRA db:status] Set MIGRATION_DATABASE_URL or DATABASE_URL to the database you want to check."
    );
    process.exit(1);
  }

  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .toSorted();

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 15000 });
  await client.connect();
  let applied: Set<string>;
  try {
    await client.query("BEGIN READ ONLY");
    const exists = await client.query<{ ok: boolean }>(
      "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS ok"
    );
    applied = new Set(
      exists.rows[0]?.ok
        ? (await client.query<{ version: string }>("SELECT version FROM schema_migrations")).rows.map(
            (r) => r.version
          )
        : []
    );
    await client.query("ROLLBACK");
  } finally {
    await client.end();
  }

  const pending = files.filter((f) => !applied.has(f));
  console.info(`[MARRA db:status] ${files.length - pending.length} of ${files.length} migrations applied.`);
  if (pending.length === 0) {
    console.info("[MARRA db:status] Database is up to date.");
    return;
  }
  console.warn(`[MARRA db:status] Pending (run \`npm run db:migrate\`):\n  ${pending.join("\n  ")}`);
  process.exit(2);
}

main().catch((err) => {
  console.error("[MARRA db:status] Failed:", err);
  process.exit(1);
});
