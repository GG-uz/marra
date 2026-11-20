import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import { PGlite } from "@electric-sql/pglite";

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

export async function ensureDbReady(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const targetPgliteDir = process.env.BSL_PGLITE_DIR?.trim() || ".data/bsl-pg";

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
          dbState.pgPool = new Pool({
            connectionString: databaseUrl,
            max: 10,
            idleTimeoutMillis: 30000,
          });
        }
        await runMigrations(createPgExecutor(dbState.pgPool));
      } else {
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
    })();
  }

  await dbState.initPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number }> {
  await ensureDbReady();
  if (dbState.pgPool) {
    const res = await dbState.pgPool.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
  }
  if (dbState.pglite) {
    const res = await dbState.pglite.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  }
  throw new Error("Database driver is not initialized");
}

export async function withTransaction<T>(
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
 * Executes a transaction with PostgreSQL session context variables configured
 * for defense-in-depth Row-Level Security (RLS) policies in 0002_rls_policies.sql.
 */
export async function withTenantTransaction<T>(
  actor: { id: string; role: string; bankId: string | null } | null,
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  return withTransaction(async (tx) => {
    await tx.query("SELECT set_config('app.current_user_id', $1, true)", [
      actor?.id ?? "",
    ]);
    await tx.query("SELECT set_config('app.current_role', $1, true)", [
      actor?.role ?? "GUEST",
    ]);
    await tx.query("SELECT set_config('app.current_bank_id', $1, true)", [
      actor?.bankId ?? "",
    ]);
    return fn(tx);
  });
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
}
