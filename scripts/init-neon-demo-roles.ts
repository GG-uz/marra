/**
 * Idempotent least-privilege PostgreSQL role provisioning for Neon demo databases.
 *
 * Preserves MARRA's PostgreSQL Row-Level Security (RLS) by creating:
 * - `bsl_migrator`    (LOGIN NOSUPERUSER NOBYPASSRLS) — runs migrations + demo seed via direct URL
 * - `bsl_app_runtime` (NOLOGIN NOSUPERUSER NOBYPASSRLS) — receives DML grants in migration 0003
 * - `bsl_app`         (LOGIN NOSUPERUSER NOBYPASSRLS, inherits `bsl_app_runtime`) — Vercel runtime URL
 *
 * Usage (pass secrets via environment variables; never commit passwords):
 *   NEON_ADMIN_URL="postgres://neondb_owner:...@ep-xxx.aws.neon.tech/neondb?sslmode=require" \
 *   BSL_MIGRATOR_PASSWORD="..." \
 *   BSL_APP_PASSWORD="..." \
 *   npx tsx scripts/init-neon-demo-roles.ts
 */
import { Client } from "pg";

function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function main() {
  const adminUrl = process.env.NEON_ADMIN_URL?.trim();
  const migratorPass = process.env.BSL_MIGRATOR_PASSWORD?.trim();
  const appPass = process.env.BSL_APP_PASSWORD?.trim();

  if (!adminUrl || !migratorPass || !appPass) {
    console.error(
      "Missing required environment variables: NEON_ADMIN_URL, BSL_MIGRATOR_PASSWORD, BSL_APP_PASSWORD"
    );
    process.exit(1);
  }

  const client = new Client({ connectionString: adminUrl });
  await client.connect();

  try {
    const dbRes = await client.query<{ db: string }>("SELECT current_database() AS db");
    const dbName = dbRes.rows[0]?.db;
    if (!dbName || !/^[a-zA-Z0-9_]+$/.test(dbName)) {
      throw new Error(`Unexpected database name: ${dbName}`);
    }

    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_migrator') THEN
          CREATE ROLE bsl_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOBYPASSRLS;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app_runtime') THEN
          CREATE ROLE bsl_app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app') THEN
          CREATE ROLE bsl_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOBYPASSRLS;
        END IF;
      END $$;
    `);

    await client.query(`ALTER ROLE bsl_migrator WITH PASSWORD ${quoteLiteral(migratorPass)}`);
    await client.query(`ALTER ROLE bsl_app WITH PASSWORD ${quoteLiteral(appPass)}`);
    await client.query(`ALTER ROLE bsl_app SET statement_timeout = '15s'`);
    await client.query(`GRANT bsl_app_runtime TO bsl_app`);
    await client.query(`GRANT bsl_app_runtime TO bsl_migrator WITH ADMIN OPTION`);

    await client.query(`GRANT CONNECT ON DATABASE "${dbName}" TO bsl_migrator, bsl_app`);
    await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO bsl_migrator`);
    await client.query(`GRANT USAGE ON SCHEMA public TO bsl_app_runtime, bsl_app`);

    const verify = await client.query<{
      rolname: string;
      rolcanlogin: boolean;
      rolsuper: boolean;
      rolbypassrls: boolean;
      rolcreatedb: boolean;
      rolcreaterole: boolean;
    }>(`
      SELECT rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
      FROM pg_roles
      WHERE rolname IN ('bsl_migrator', 'bsl_app_runtime', 'bsl_app')
      ORDER BY rolname
    `);

    console.info(`[MARRA Neon Init] Roles verified on database "${dbName}":`);
    console.table(verify.rows);

    const appRole = verify.rows.find((r) => r.rolname === "bsl_app");
    if (!appRole || appRole.rolsuper || appRole.rolbypassrls || !appRole.rolcanlogin) {
      throw new Error("Verification failed: bsl_app is not a least-privilege NOBYPASSRLS login role");
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[MARRA Neon Init] Failed:", err);
  process.exit(1);
});
