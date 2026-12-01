import { isIP } from "node:net";

interface Bucket {
  timestamps: number[];
  expiresAt: number;
}

const MAX_IP_BUCKETS = 5000;
const MAX_PROTECTED_BUCKETS = 5000;
const PROTECTED_KEY_PREFIXES = [
  "login:email",
  "pwd-reset-email",
  "admin-",
  "logo-upload:",
  "challenge-",
  "player-",
  "team-",
  "bank-update:",
];

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  readonly backend: "memory" | "redis";
  consume(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<RateLimitResult>;
  reset(): Promise<void> | void;
}

function isProtectedBucketKey(key: string): boolean {
  return PROTECTED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function pruneBucketMap(
  map: Map<string, Bucket>,
  maxSize: number,
  now: number
): void {
  if (map.size < maxSize) return;
  for (const [k, b] of map.entries()) {
    if (b.expiresAt <= now) {
      map.delete(k);
    }
  }
  if (map.size >= maxSize) {
    const overflow = map.size - Math.floor(maxSize * 0.8);
    let removed = 0;
    for (const k of map.keys()) {
      map.delete(k);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

/**
 * Bounded sliding-window in-memory rate-limit store with isolated account/actor vs IP pools
 * and true LRU key refresh so high-cardinality spoofed-IP floods cannot evict account lockouts.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  readonly backend = "memory" as const;
  private readonly ipBuckets = new Map<string, Bucket>();
  private readonly protectedBuckets = new Map<string, Bucket>();

  consumeSync(
    key: string,
    maxRequests: number,
    windowMs: number
  ): RateLimitResult {
    const now = Date.now();
    const isProtected = isProtectedBucketKey(key);
    const targetMap = isProtected ? this.protectedBuckets : this.ipBuckets;
    const maxCap = isProtected ? MAX_PROTECTED_BUCKETS : MAX_IP_BUCKETS;

    pruneBucketMap(targetMap, maxCap, now);

    const windowStart = now - windowMs;
    const existing = targetMap.get(key);
    const bucket: Bucket = existing ?? {
      timestamps: [],
      expiresAt: now + windowMs,
    };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
    bucket.expiresAt = now + windowMs;

    // Refresh insertion order for true LRU eviction behavior
    if (existing) {
      targetMap.delete(key);
    }

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000)
      );
      targetMap.set(key, bucket);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    bucket.timestamps.push(now);
    targetMap.set(key, bucket);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - bucket.timestamps.length),
      retryAfterSeconds: 0,
    };
  }

  async consume(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<RateLimitResult> {
    return this.consumeSync(key, maxRequests, windowMs);
  }

  reset(): void {
    this.ipBuckets.clear();
    this.protectedBuckets.clear();
  }
}

export interface RedisRestRateLimitConfig {
  url: string;
  token: string;
  keyPrefix?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  fallbackStore?: MemoryRateLimitStore;
}

let lastRedisFallbackWarnAt = 0;

function warnRedisFallback(reason: string): void {
  const now = Date.now();
  if (now - lastRedisFallbackWarnAt < 60_000) return;
  lastRedisFallbackWarnAt = now;
  console.warn("[MARRA RateLimit] Redis REST degraded, falling back to local memory store:", {
    reason,
  });
}

/**
 * Optional distributed Redis REST rate-limit store for multi-instance deployments
 * (compatible with self-hosted Redis REST proxy or Upstash Redis REST API).
 * Uses bounded HTTP timeouts and falls back safely to the local bounded in-memory store if Redis is unreachable.
 */
export class RedisRestRateLimitStore implements RateLimitStore {
  readonly backend = "redis" as const;
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly keyPrefix: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly fallbackStore: MemoryRateLimitStore;

  constructor(config: RedisRestRateLimitConfig) {
    if (!config.url || !config.token) {
      throw new Error(
        "Redis rate limiter requires REDIS_REST_URL and REDIS_REST_TOKEN"
      );
    }
    this.baseUrl = config.url.replace(/\/+$/, "");
    this.token = config.token;
    this.keyPrefix = config.keyPrefix ?? "bsl:rl:";
    this.timeoutMs = config.timeoutMs ?? 3000;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.fallbackStore = config.fallbackStore ?? new MemoryRateLimitStore();
  }

  async consume(
    key: string,
    maxRequests: number,
    windowMs: number
  ): Promise<RateLimitResult> {
    const namespacedKey = `${this.keyPrefix}${key}`;
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", namespacedKey],
          ["PTTL", namespacedKey],
        ]),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!res.ok) {
        warnRedisFallback(`HTTP_${res.status}`);
        return this.fallbackStore.consumeSync(key, maxRequests, windowMs);
      }

      const payload = (await res.json()) as Array<{ result?: number }>;
      const count = Number(payload[0]?.result ?? 1);
      let pttl = Number(payload[1]?.result ?? -1);

      if (count === 1 || pttl < 0) {
        await this.fetchImpl(`${this.baseUrl}/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([["PEXPIRE", namespacedKey, String(windowMs)]]),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        pttl = windowMs;
      }

      if (count > maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
        };
      }

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds: 0,
      };
    } catch (err) {
      warnRedisFallback(err instanceof Error ? err.name : "FETCH_ERROR");
      return this.fallbackStore.consumeSync(key, maxRequests, windowMs);
    }
  }

  reset(): void {
    this.fallbackStore.reset();
  }
}

const defaultMemoryStore = new MemoryRateLimitStore();
let activeStoreOverride: RateLimitStore | null = null;
let cachedRedisStore: RedisRestRateLimitStore | null = null;
let cachedRedisSignature = "";
let warnedServerlessMemory = false;

export function getRateLimitStore(
  env: NodeJS.ProcessEnv = process.env
): RateLimitStore {
  if (activeStoreOverride) return activeStoreOverride;

  const backend = env.BSL_RATE_LIMIT_BACKEND?.trim().toLowerCase();
  const redisUrl = env.REDIS_REST_URL?.trim() || "";
  const redisToken = env.REDIS_REST_TOKEN?.trim() || "";

  if (backend === "redis") {
    if (!redisUrl || !redisToken) {
      if (env.NODE_ENV === "production" && env.BSL_DEMO_MODE !== "true") {
        throw new Error(
          "BSL_RATE_LIMIT_BACKEND=redis requires REDIS_REST_URL and REDIS_REST_TOKEN in production"
        );
      }
      return defaultMemoryStore;
    }
    const sig = `${redisUrl}|${redisToken}`;
    if (!cachedRedisStore || cachedRedisSignature !== sig) {
      cachedRedisStore = new RedisRestRateLimitStore({
        url: redisUrl,
        token: redisToken,
        fallbackStore: defaultMemoryStore,
      });
      cachedRedisSignature = sig;
    }
    return cachedRedisStore;
  }

  if (
    env.VERCEL === "1" &&
    env.NODE_ENV === "production" &&
    env.BSL_DEMO_MODE !== "true" &&
    !warnedServerlessMemory
  ) {
    warnedServerlessMemory = true;
    console.warn(
      "[MARRA RateLimit] Running in-memory rate limiter on serverless runtime; set BSL_RATE_LIMIT_BACKEND=redis with REDIS_REST_URL/REDIS_REST_TOKEN for cross-isolate enforcement."
    );
  }

  return defaultMemoryStore;
}

export function setRateLimitStoreForTests(store: RateLimitStore | null): void {
  activeStoreOverride = store;
  cachedRedisStore = null;
  cachedRedisSignature = "";
}

/**
 * Synchronous bounded in-memory rate check (for single-instance calls & tests).
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  return defaultMemoryStore.consumeSync(key, maxRequests, windowMs);
}

/**
 * Pluggable async rate limit check supporting both local bounded memory (default)
 * and distributed Redis REST (`BSL_RATE_LIMIT_BACKEND=redis`).
 */
export async function checkRateLimitAsync(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  return getRateLimitStore().consume(key, maxRequests, windowMs);
}

export function resetRateLimiter(): void {
  defaultMemoryStore.reset();
  if (activeStoreOverride) {
    void activeStoreOverride.reset();
  }
}

function sanitizeIpCandidate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let candidate = raw.trim();
  if (!candidate || candidate.length > 64) return null;

  // Strip IPv6 bracket wrapper with optional port: [2001:db8::1]:443
  if (candidate.startsWith("[")) {
    const closeIdx = candidate.indexOf("]");
    if (closeIdx > 1) {
      candidate = candidate.slice(1, closeIdx);
    }
  } else if (candidate.includes(".") && candidate.includes(":")) {
    // Strip IPv4:port suffix (e.g. 203.0.113.10:54321)
    const lastColon = candidate.lastIndexOf(":");
    const maybeIpv4 = candidate.slice(0, lastColon);
    if (isIP(maybeIpv4) === 4) {
      candidate = maybeIpv4;
    }
  }

  return isIP(candidate) !== 0 ? candidate.toLowerCase() : null;
}

export interface HeaderBag {
  get(name: string): string | null;
}

/**
 * Extracts a validated client IP address from request/SSR headers without trusting
 * spoofable leftmost X-Forwarded-For entries ahead of platform-verified headers.
 * Rejects non-IP strings so `audit_logs.ip_address` and rate-limit keys cannot be polluted.
 */
export function getClientIpFromHeaders(
  headers: HeaderBag,
  env: NodeJS.ProcessEnv = process.env
): string {
  // 1. Platform-verified single-client headers (Cloudflare / Vercel / Nginx real_ip)
  for (const headerName of [
    "cf-connecting-ip",
    "x-vercel-forwarded-for",
    "x-real-ip",
  ]) {
    const raw = headers.get(headerName);
    if (raw) {
      const first = raw.split(",")[0];
      const valid = sanitizeIpCandidate(first);
      if (valid) return valid;
    }
  }

  // 2. X-Forwarded-For: select rightmost trusted hop (default 1 reverse proxy hop)
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      const configuredHops = Number(env.BSL_TRUSTED_PROXY_HOPS?.trim() || "1");
      const trustedHops =
        Number.isInteger(configuredHops) && configuredHops >= 1
          ? configuredHops
          : 1;
      const targetIdx = Math.max(0, hops.length - trustedHops);
      const valid = sanitizeIpCandidate(hops[targetIdx]);
      if (valid) return valid;
      return "unknown";
    }
  }

  return "local";
}

export function getClientIp(request: Request): string {
  return getClientIpFromHeaders(request.headers);
}
