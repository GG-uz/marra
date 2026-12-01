import { closeDb, ensureDbReady, query } from "../src/lib/db/client";

async function main() {
  // Prefer dedicated migrator connection when deploying with least-privilege runtime DB users
  if (process.env.MIGRATION_DATABASE_URL?.trim()) {
    process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL.trim();
  }
  await ensureDbReady({ runMigrations: true });
  const res = await query<{ version: string; applied_at: string }>(
    "SELECT version, applied_at FROM schema_migrations ORDER BY version ASC"
  );
  console.info(
    `[MARRA migrate] Applied ${res.rows.length} migration(s):`,
    res.rows.map((r) => r.version).join(", ")
  );
  await closeDb();
}

main().catch((err) => {
  console.error("[MARRA migrate] Failed:", err);
  process.exit(1);
});
