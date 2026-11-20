interface Bucket {
  timestamps: number[];
  expiresAt: number;
}

const MAX_BUCKETS = 5000;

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

/**
 * Bounded sliding-window in-memory rate-limit store.
 * Default for local development and single-instance pilot deployments.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  readonly backend = "memory" as const;
  private readonly buckets = new Map<string, Bucket>();

  private pruneExpiredBuckets(now: number): void {
    if (this.buckets.size < MAX_BUCKETS) return;
    for (const [k, b] of this.buckets.entries()) {
      if (b.expiresAt <= now) {
        this.buckets.delete(k);
      }
    }
    // Hard cap safeguard against high-cardinality IP flood
    if (this.buckets.size >= MAX_BUCKETS) {
      const overflow = this.buckets.size - Math.floor(MAX_BUCKETS * 0.8);
      let removed = 0;
      for (const k of this.buckets.keys()) {
        this.buckets.delete(k);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  consumeSync(
    key: string,
    maxRequests: number,
    windowMs: number
  ): RateLimitResult {
    const now = Date.now();
    this.pruneExpiredBuckets(now);

    const windowStart = now - windowMs;
    const bucket = this.buckets.get(key) ?? {
      timestamps: [],
      expiresAt: now + windowMs,
    };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > windowStart);
    bucket.expiresAt = now + windowMs;

    if (bucket.timestamps.length >= maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + windowMs - now) / 1000)
      );
      this.buckets.set(key, bucket);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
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
    this.buckets.clear();
  }
}

export interface RedisRestRateLimitConfig {
  url: string;
  token: string;
  keyPrefix?: string;
  fetchImpl?: typeof fetch;
  fallbackStore?: MemoryRateLimitStore;
}

/**
 * Optional distributed Redis REST rate-limit store for multi-instance deployments
 * (compatible with self-hosted Redis REST proxy or Upstash Redis REST API).
 * Falls back safely to the local bounded in-memory store if Redis is unreachable.
 */
export class RedisRestRateLimitStore implements RateLimitStore {
  readonly backend = "redis" as const;
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly keyPrefix: string;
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
      });

      if (!res.ok) {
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
    } catch {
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

export function getRateLimitStore(
  env: NodeJS.ProcessEnv = process.env
): RateLimitStore {
  if (activeStoreOverride) return activeStoreOverride;

  const backend = env.BSL_RATE_LIMIT_BACKEND?.trim().toLowerCase();
  if (
    backend === "redis" &&
    env.REDIS_REST_URL?.trim() &&
    env.REDIS_REST_TOKEN?.trim()
  ) {
    if (!cachedRedisStore) {
      cachedRedisStore = new RedisRestRateLimitStore({
        url: env.REDIS_REST_URL.trim(),
        token: env.REDIS_REST_TOKEN.trim(),
        fallbackStore: defaultMemoryStore,
      });
    }
    return cachedRedisStore;
  }

  return defaultMemoryStore;
}

export function setRateLimitStoreForTests(store: RateLimitStore | null): void {
  activeStoreOverride = store;
  cachedRedisStore = null;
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

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}
