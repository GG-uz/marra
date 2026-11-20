import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createLogoStorageFromEnv,
  extractManagedLogoFilename,
  isSafeLogoFilename,
  LocalPersistentLogoStorage,
  S3CompatibleLogoStorage,
} from "@/lib/storage/logo-storage";
import {
  checkRateLimitAsync,
  getRateLimitStore,
  MemoryRateLimitStore,
  RedisRestRateLimitStore,
  resetRateLimiter,
  setRateLimitStoreForTests,
} from "@/lib/security/rate-limit";

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe("Persistent Logo Storage Abstraction", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes atomically, reads back, deletes, and rejects path traversal on LocalPersistentLogoStorage", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bsl-logo-test-"));
    tempDirs.push(tmpDir);

    const storage = new LocalPersistentLogoStorage(tmpDir);
    expect(storage.driver).toBe("local");

    const fileId = `${crypto.randomUUID()}.png`;
    const putRes = await storage.put(fileId, VALID_PNG_BYTES, "image/png");
    expect(putRes.publicUrl).toBe(`/api/uploads/banks/${fileId}`);

    const readBack = await storage.get(fileId);
    expect(readBack).not.toBeNull();
    expect(readBack?.contentType).toBe("image/png");
    expect(Array.from(readBack!.bytes)).toEqual(Array.from(VALID_PNG_BYTES));

    // Rejects path traversal and non-UUID / SVG filenames
    expect(isSafeLogoFilename("../etc/passwd")).toBe(false);
    expect(isSafeLogoFilename(`${crypto.randomUUID()}.svg`)).toBe(false);
    await expect(
      storage.put("../evil.png", VALID_PNG_BYTES, "image/png")
    ).rejects.toThrow();
    expect(await storage.get("../evil.png")).toBeNull();

    // Deletes cleanly
    await storage.delete(fileId);
    expect(await storage.get(fileId)).toBeNull();
  });

  it("extracts managed logo filenames safely and ignores external or tampered URLs", () => {
    const validFile = `${crypto.randomUUID()}.webp`;
    expect(extractManagedLogoFilename(`/api/uploads/banks/${validFile}`)).toBe(
      validFile
    );
    expect(extractManagedLogoFilename("/api/uploads/banks/../secret.png")).toBeNull();
    expect(extractManagedLogoFilename("https://cdn.example.uz/logo.png")).toBeNull();
    expect(extractManagedLogoFilename(null)).toBeNull();
  });

  it("validates S3 config and signs PUT/GET/DELETE requests with AWS4-HMAC-SHA256", async () => {
    expect(() =>
      createLogoStorageFromEnv({
        NODE_ENV: "test",
        BSL_STORAGE_DRIVER: "s3",
      })
    ).toThrow(/BSL_S3_ENDPOINT/);

    const requests: { url: string; method: string; auth: string }[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({
        url: String(input),
        method: init?.method ?? "GET",
        auth: headers.authorization ?? "",
      });
      if (init?.method === "GET") {
        return new Response(Buffer.from(VALID_PNG_BYTES), { status: 200 });
      }
      return new Response(null, { status: 200 });
    };

    const s3 = new S3CompatibleLogoStorage({
      endpoint: "https://s3.uz-local.example",
      bucket: "bsl-media",
      region: "uz-tashkent-1",
      accessKeyId: "AKIA_TEST_KEY",
      secretAccessKey: "TEST_SECRET_KEY",
      fetchImpl: mockFetch,
    });

    const filename = `${crypto.randomUUID()}.png`;
    const stored = await s3.put(filename, VALID_PNG_BYTES, "image/png");
    expect(stored.publicUrl).toBe(`/api/uploads/banks/${filename}`);

    const fetched = await s3.get(filename);
    expect(fetched?.contentType).toBe("image/png");
    expect(Array.from(fetched!.bytes)).toEqual(Array.from(VALID_PNG_BYTES));

    await s3.delete(filename);

    expect(requests.map((r) => r.method)).toEqual(["PUT", "GET", "DELETE"]);
    for (const req of requests) {
      expect(req.url).toBe(`https://s3.uz-local.example/bsl-media/banks/${filename}`);
      expect(req.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIA_TEST_KEY\/\d{8}\/uz-tashkent-1\/s3\/aws4_request/);
    }
  });
});

describe("Pluggable Rate Limiter (Memory & Redis REST)", () => {
  afterEach(() => {
    setRateLimitStoreForTests(null);
    resetRateLimiter();
  });

  it("enforces bounded sliding-window rate limits in memory by default", async () => {
    const store = getRateLimitStore({ NODE_ENV: "test" });
    expect(store.backend).toBe("memory");

    const r1 = await checkRateLimitAsync("test-mem-key", 2, 10_000);
    const r2 = await checkRateLimitAsync("test-mem-key", 2, 10_000);
    const r3 = await checkRateLimitAsync("test-mem-key", 2, 10_000);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("supports distributed Redis REST pipeline and safely falls back to memory when Redis fails", async () => {
    let counter = 0;
    const mockFetch: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? "[]")) as string[][];
      if (body[0]?.[0] === "INCR") {
        counter += 1;
        return new Response(
          JSON.stringify([
            { result: counter },
            { result: counter === 1 ? -1 : 45_000 },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify([{ result: 1 }]), { status: 200 });
    };

    const redisStore = new RedisRestRateLimitStore({
      url: "https://redis-rest.local.example",
      token: "test-token",
      fetchImpl: mockFetch,
    });
    setRateLimitStoreForTests(redisStore);

    expect((await checkRateLimitAsync("dist-key", 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimitAsync("dist-key", 2, 60_000)).allowed).toBe(true);
    const blocked = await checkRateLimitAsync("dist-key", 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Fallback when Redis throws network error
    const failingRedis = new RedisRestRateLimitStore({
      url: "https://unreachable.local.example",
      token: "test-token",
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED");
      },
      fallbackStore: new MemoryRateLimitStore(),
    });
    expect((await failingRedis.consume("fallback-k", 1, 10_000)).allowed).toBe(true);
    expect((await failingRedis.consume("fallback-k", 1, 10_000)).allowed).toBe(false);
  });
});
