import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { attachDatabasePool } from "@vercel/functions";
import { clearPublicCache, isPublicDataWrite } from "@/lib/db/public-cache";

// Node gives each address of a host only 250 ms. A small, busy server can miss
// that for every Neon address at once and fail to connect.
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  exec(sql: string): Promise<void>;
}

interface GlobalDbState {
  pgPool?: Pool;
  pglite?: PGlite;
  initPromise?: Promise<void>;
  pgliteDir?: string;
  autoDropToRuntimeRole?: boolean;
}

const globalForDb = globalThis as unknown as { __bslDbState?: GlobalDbState };
const dbState: GlobalDbState = (globalForDb.__bslDbState ??= {});

function getMigrationsDir(): string {
  return path.join(process.cwd(), "supabase", "migrations");
}

function getMigrationFiles(): { version: string; sql: string }[] {
  const dir = getMigrationsDir();
  if (!fs.existsSync(dir)) {
    throw new Error(`Migrations directory not found: ${dir}`);
  }
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .toSorted()
    .map((file) => ({
      version: file,
      sql: fs.readFileSync(path.join(dir, file), "utf8"),
    }));
}

async function runMigrations(client: DbClient): Promise<void> {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const applied = await client.query<{ version: string }>(
    "SELECT version FROM schema_migrations"
  );
  const appliedSet = new Set(applied.rows.map((r) => r.version));

  for (const migration of getMigrationFiles()) {
    if (appliedSet.has(migration.version)) continue;
    await client.exec(migration.sql);
    await client.query(
      "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
      [migration.version]
    );
  }
}

function createPgExecutor(pool: Pool): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await pool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
  };
}

function createPgliteExecutor(pg: PGlite): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await pg.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
  };
}

export interface TenantActor {
  id: string;
  role: string;
  organizationId?: string | null;
  bankId?: string | null;
}

const VALID_PG_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Resolves the PostgreSQL connection URL cleanly across runtime, migration, and admin CLI scripts:
 * - Migrations (`runMigrations: true`): `MIGRATION_DATABASE_URL` -> `DATABASE_URL` (never least-privilege runtime URL).
 * - Admin/seed CLIs (`preferDirect: true`): `MIGRATION_DATABASE_URL` -> `DATABASE_URL` -> `BSL_RUNTIME_DATABASE_URL`.
 * - App runtime (default): `BSL_RUNTIME_DATABASE_URL` -> `DATABASE_URL`.
 */
export function resolveDatabaseUrl(options?: {
  runMigrations?: boolean;
  preferDirect?: boolean;
}): string {
  if (options?.runMigrations) {
    return (
      process.env.MIGRATION_DATABASE_URL?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      ""
    );
  }
  if (options?.preferDirect) {
    return (
      process.env.MIGRATION_DATABASE_URL?.trim() ||
      process.env.DATABASE_URL?.trim() ||
      process.env.BSL_RUNTIME_DATABASE_URL?.trim() ||
      ""
    );
  }
  return (
    process.env.BSL_RUNTIME_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    ""
  );
}

/**
 * Resolves the restricted PostgreSQL role to assume via `SET LOCAL ROLE`.
 * - On local PGlite (no external DB URL), PGlite runs as superuser `postgres`, so we ALWAYS
 *   drop privileges into `bsl_app_runtime` (NOSUPERUSER, NOBYPASSRLS) inside tenant transactions.
 * - On external PostgreSQL (`BSL_RUNTIME_DATABASE_URL` or `DATABASE_URL`), operators should connect
 *   directly as the restricted login user `bsl_app` (which inherits `bsl_app_runtime` and has
 *   NOSUPERUSER NOBYPASSRLS), or explicitly set `BSL_DB_RUNTIME_ROLE=bsl_app_runtime`.
 */
export function resolveRuntimeRole(): string | null {
  const configured = process.env.BSL_DB_RUNTIME_ROLE?.trim();
  if (configured) {
    if (configured.toLowerCase() === "none") return null;
    if (!VALID_PG_IDENTIFIER.test(configured)) {
      throw new Error(`Invalid BSL_DB_RUNTIME_ROLE identifier: ${configured}`);
    }
    return configured;
  }
  const databaseUrl = resolveDatabaseUrl();
  if (!databaseUrl) {
    return "bsl_app_runtime";
  }
  return dbState.autoDropToRuntimeRole ? "bsl_app_runtime" : null;
}

export async function ensureDbReady(options?: {
  runMigrations?: boolean;
  preferDirect?: boolean;
}): Promise<void> {
  const databaseUrl = resolveDatabaseUrl(options);
  const targetPgliteDir = process.env.BSL_PGLITE_DIR?.trim() || ".data/bsl-pg";
  const shouldRunMigrations =
    options?.runMigrations === true ||
    !databaseUrl ||
    process.env.BSL_AUTO_MIGRATE === "true";

  // Allow isolated test suites to switch pglite data directory cleanly
  if (!databaseUrl && dbState.pgliteDir && dbState.pgliteDir !== targetPgliteDir) {
    if (dbState.pglite) {
      await dbState.pglite.close();
      dbState.pglite = undefined;
    }
    dbState.initPromise = undefined;
    dbState.pgliteDir = undefined;
  }

  if (!dbState.initPromise) {
    dbState.initPromise = (async () => {
      if (databaseUrl) {
        if (!dbState.pgPool) {
          const isVercel = process.env.VERCEL === "1";
          dbState.pgPool = new Pool({
            connectionString: databaseUrl,
            max: isVercel ? 5 : 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000,
            query_timeout: 15000,
          });
          if (isVercel) {
            attachDatabasePool(dbState.pgPool);
          }
          // Prevent unhandled EventEmitter 'error' crashes when an idle PostgreSQL connection drops
          dbState.pgPool.on("error", (err) => {
            const pgCode = (err as { code?: string }).code ?? "POOL_ERROR";
            console.error("[MARRA PG Pool Error]", { code: pgCode });
          });
        }
        if (shouldRunMigrations) {
          await runMigrations(createPgExecutor(dbState.pgPool));
        } else {
          // Runtime least-privilege role does not own schema DDL; verify connectivity only
          await dbState.pgPool.query("SELECT 1");
        }

        // Defense-in-depth: if external PostgreSQL connects as superuser, BYPASSRLS, or table owner
        // without BSL_DB_RUNTIME_ROLE explicitly set, automatically drop into bsl_app_runtime
        // inside tenant transactions (or fail closed in production if bsl_app_runtime is missing).
        if (!process.env.BSL_DB_RUNTIME_ROLE?.trim()) {
          const roleInspect = await dbState.pgPool.query<{
            rolsuper: boolean;
            rolbypassrls: boolean;
            is_table_owner: boolean;
            has_runtime_role: boolean;
          }>(`
            SELECT
              r.rolsuper,
              r.rolbypassrls,
              EXISTS (
                SELECT 1 FROM pg_tables
                WHERE schemaname = 'public'
                  AND tablename = 'organizations'
                  AND tableowner = current_user
              ) AS is_table_owner,
              EXISTS (
                SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app_runtime'
              ) AS has_runtime_role
            FROM pg_roles r
            WHERE r.rolname = current_user
          `);
          const info = roleInspect.rows[0];
          if (info && (info.rolsuper || info.rolbypassrls || info.is_table_owner)) {
            if (info.has_runtime_role) {
              dbState.autoDropToRuntimeRole = true;
            } else if (
              process.env.NODE_ENV === "production" &&
              process.env.BSL_DEMO_MODE !== "true" &&
              !options?.runMigrations &&
              !options?.preferDirect
            ) {
              throw new Error(
                "Refusing to run production queries as PostgreSQL superuser/BYPASSRLS/table-owner without bsl_app_runtime role"
              );
            }
          } else {
            dbState.autoDropToRuntimeRole = false;
          }
        }
      } else {
        if (process.env.VERCEL === "1" || process.env.RENDER === "true") {
          throw new Error(
            "DATABASE_URL must be configured on Vercel and Render (local PGlite files do not survive there)"
          );
        }
        if (!dbState.pglite) {
          if (targetPgliteDir === "memory://") {
            dbState.pglite = new PGlite();
          } else {
            const resolved = path.isAbsolute(targetPgliteDir)
              ? targetPgliteDir
              : path.join(process.cwd(), targetPgliteDir);
            fs.mkdirSync(path.dirname(resolved), { recursive: true });
            dbState.pglite = new PGlite(resolved);
          }
          await dbState.pglite.waitReady;
          dbState.pgliteDir = targetPgliteDir;
        }
        await runMigrations(createPgliteExecutor(dbState.pglite));
      }
    })().catch((err) => {
      // Clear failed init promise so transient DB outages recover automatically on the next request
      dbState.initPromise = undefined;
      throw err;
    });
  }

  await dbState.initPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  await ensureDbReady();
  try {
    if (dbState.pgPool) {
      const res = await dbState.pgPool.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    }
    if (dbState.pglite) {
      const res = await dbState.pglite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    }
    throw new Error("Database driver is not initialized");
  } finally {
    if (isPublicDataWrite(sql)) clearPublicCache();
  }
}

/**
 * Runs `fn` in one transaction. If it changed public data, the public cache is
 * dropped once the transaction has ended (also after an error: a commit may have
 * gone through even when its reply was lost).
 */
export async function withTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  let changedPublicData = false;
  try {
    return await runTransaction((tx) =>
      fn({
        query(sql, params) {
          changedPublicData ||= isPublicDataWrite(sql);
          return tx.query(sql, params);
        },
        exec(sql) {
          changedPublicData ||= isPublicDataWrite(sql);
          return tx.exec(sql);
        },
      })
    );
  } finally {
    if (changedPublicData) clearPublicCache();
  }
}

async function runTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  await ensureDbReady();

  if (dbState.pgPool) {
    const client: PoolClient = await dbState.pgPool.connect();
    try {
      await client.query("BEGIN");
      const tx: DbClient = {
        async query<R extends QueryResultRow = QueryResultRow>(
          sql: string,
          params: unknown[] = []
        ) {
          const res = await client.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        },
        async exec(sql: string) {
          await client.query(sql);
        },
      };
      const result = await fn(tx);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  if (dbState.pglite) {
    return dbState.pglite.transaction(async (pgTx) => {
      const tx: DbClient = {
        async query<R extends QueryResultRow = QueryResultRow>(
          sql: string,
          params: unknown[] = []
        ) {
          const res = await pgTx.query<R>(sql, params);
          return {
            rows: res.rows,
            rowCount: res.affectedRows ?? res.rows.length,
          };
        },
        async exec(sql: string) {
          await pgTx.exec(sql);
        },
      };
      return fn(tx);
    });
  }

  throw new Error("Database driver is not initialized");
}

/**
 * Executes a transaction under the restricted non-superuser PostgreSQL role (`bsl_app_runtime`
 * locally or via `BSL_DB_RUNTIME_ROLE`, or direct `bsl_app` login on external PostgreSQL)
 * with transaction-scoped identity context (`is_local = true`) for database-layer RLS enforcement.
 */
export async function withTenantTransaction<T>(
  actor: TenantActor | null,
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  return withTransaction(async (tx) => {
    const runtimeRole = resolveRuntimeRole();
    if (runtimeRole) {
      await tx.query(`SET LOCAL ROLE ${runtimeRole}`);
    }
    await tx.query("SELECT set_config('app.current_user_id', $1, true)", [
      actor?.id ?? "",
    ]);
    await tx.query("SELECT set_config('app.current_role', $1, true)", [
      actor?.role ?? "GUEST",
    ]);
    const orgId = actor?.organizationId ?? actor?.bankId ?? "";
    await tx.query("SELECT set_config('app.current_organization_id', $1, true)", [
      orgId,
    ]);
    await tx.query("SELECT set_config('app.current_bank_id', $1, true)", [
      orgId,
    ]);
    return fn(tx);
  });
}

/**
 * Controlled transaction scope for unauthenticated authentication flows
 * (session lookup, login, invitation acceptance, password reset).
 * Still drops privileges into the restricted runtime role; grants access ONLY to
 * `AUTH_SYSTEM`-permitted RLS policies (`banks` status lookup, `invitations`, `password_reset_tokens`).
 */
export async function withAuthSystemTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  return withTenantTransaction(
    { id: "", role: "AUTH_SYSTEM", bankId: null },
    fn
  );
}

export async function closeDb(): Promise<void> {
  if (dbState.pgPool) {
    await dbState.pgPool.end();
    dbState.pgPool = undefined;
  }
  if (dbState.pglite) {
    await dbState.pglite.close();
    dbState.pglite = undefined;
  }
  dbState.initPromise = undefined;
  dbState.pgliteDir = undefined;
  dbState.autoDropToRuntimeRole = undefined;
}
