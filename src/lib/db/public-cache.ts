import { getServerLocale } from "@/i18n/server";

/**
 * In-memory cache for data every visitor sees (rankings, tournaments, matches,
 * organizations). Without it each page view repeats up to 17 queries, which is
 * slow on a small server and keeps the Neon database awake.
 *
 * The whole cache is dropped after every committed data change (`db/client.ts`),
 * so users never see an old result. The time limit only matters for edits made
 * outside the app, such as in the Neon SQL Editor.
 *
 * shortcut: one server process. With several (Vercel) a change would clear only
 * the process that made it, so the cache is off there.
 */
const MAX_AGE_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 300;

interface Entry {
  value: Promise<unknown>;
  expiresAt: number;
}

// Next.js bundles this module once per route; globalThis keeps one shared cache.
const globalForCache = globalThis as unknown as {
  __marraPublicCache?: Map<string, Entry>;
};
const entries = (globalForCache.__marraPublicCache ??= new Map());

export function clearPublicCache(): void {
  entries.clear();
}

const WRITE_RE =
  /\b(?:insert\s+into|delete\s+from|truncate(?:\s+table)?|merge\s+into|(?<!\bfor\s+)(?<!\bdo\s+)update(?!\s+(?:set|of)\b))\s+(?:only\s+)?(?:public\.)?"?([a-z_]+)/gi;
const DB_FUNCTION_RE = /\b(bsl_[a-z_]+)\s*\(/gi;
const PRIVATE_TABLES = new Set(["user_sessions", "audit_logs"]);
const READ_ONLY_FUNCTIONS = new Set([
  "bsl_get_public_staff_name",
  "bsl_email_unavailable_for_application",
]);

/** True when a statement may change something the public pages show. */
export function isPublicDataWrite(sql: string): boolean {
  for (const [, table] of sql.matchAll(WRITE_RE)) {
    if (!PRIVATE_TABLES.has(table!.toLowerCase())) return true;
  }
  for (const [, name] of sql.matchAll(DB_FUNCTION_RE)) {
    if (!READ_ONLY_FUNCTIONS.has(name!.toLowerCase())) return true;
  }
  return false;
}

/**
 * Wraps a public read. Simultaneous callers share one database read; everyone
 * gets their own copy. `isPublic` returns false for calls that must not be
 * shared, for example when the answer depends on who is asking.
 */
export function cachedPublicRead<A extends unknown[], R>(
  name: string,
  load: (...args: A) => Promise<R>,
  isPublic: (...args: NoInfer<A>) => boolean = () => true
): (...args: A) => Promise<R> {
  return async (...args) => {
    if (process.env.VERCEL === "1" || !isPublic(...args)) return load(...args);

    // Names differ between Russian and Uzbek; outside a request it is Russian.
    const locale = await getServerLocale().catch(() => "ru");
    const key = JSON.stringify([name, locale, args]);
    const now = Date.now();

    let entry = entries.get(key);
    if (!entry || entry.expiresAt <= now) {
      entries.delete(key);
      if (entries.size >= MAX_ENTRIES) {
        entries.delete(entries.keys().next().value!);
      }
      const fresh: Entry = { value: load(...args), expiresAt: now + MAX_AGE_MS };
      entry = fresh;
      entries.set(key, fresh);
      const forget = () => {
        if (entries.get(key) === fresh) entries.delete(key);
      };
      fresh.value.then((v) => v == null && forget(), forget);
    }
    return structuredClone(await entry.value) as R;
  };
}
