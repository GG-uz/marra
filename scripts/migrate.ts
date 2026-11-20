import { closeDb, ensureDbReady, query } from "../src/lib/db/client";

async function main() {
  await ensureDbReady();
  const res = await query<{ version: string; applied_at: string }>(
    "SELECT version, applied_at FROM schema_migrations ORDER BY version ASC"
  );
  console.info(
    `[BSL migrate] Applied ${res.rows.length} migration(s):`,
    res.rows.map((r) => r.version).join(", ")
  );
  await closeDb();
}

main().catch((err) => {
  console.error("[BSL migrate] Failed:", err);
  process.exit(1);
});
