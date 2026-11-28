import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  hashPassword,
  hashPasswordAsync,
  verifyPassword,
  verifyPasswordAsync,
} from "@/lib/auth/password";
import { shouldUseSecureCookie } from "@/lib/auth/session";
import { readBoundedBytes, readBoundedJson } from "@/lib/http";
import { sendMail } from "@/lib/mail/mailer";
import { verifySameOrigin } from "@/lib/security/csrf";
import {
  getClientIpFromHeaders,
  getRateLimitStore,
  MemoryRateLimitStore,
} from "@/lib/security/rate-limit";
import { validateSafeImageBytes } from "@/lib/security/upload";
import { extractManagedLogoFilename } from "@/lib/storage/logo-storage";
import {
  academicPlacementsSchema,
  createTournamentSchema,
  updateTournamentSchema,
} from "@/lib/validation/schemas";

const VALID_1X1_PNG = new Uint8Array(
  Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf000000060005147a0b7c0000000049454e44ae426082",
    "hex"
  )
);

const SAVED_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  APP_URL: process.env.APP_URL,
  BSL_DEMO_MODE: process.env.BSL_DEMO_MODE,
  VERCEL: process.env.VERCEL,
};

function restoreEnv() {
  const env = process.env as Record<string, string | undefined>;
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
}

describe("Security Audit Remediation — Unit Regression Suite", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("blocks cross-scheme Origin downgrade, same-site subdomain fetch, and headerless cookie/prod CSRF", () => {
    const env = process.env as Record<string, string | undefined>;
    env.APP_URL = "https://marraapp.uz";
    env.NODE_ENV = "production";
    delete env.BSL_DEMO_MODE;

    // 1. Exact HTTPS origin allowed
    expect(
      verifySameOrigin(
        new Request("https://marraapp.uz/api/teams", {
          method: "POST",
          headers: {
            host: "marraapp.uz",
            origin: "https://marraapp.uz",
          },
        })
      )
    ).toBe(true);

    // 2. Plain HTTP origin against HTTPS APP_URL blocked (scheme downgrade)
    expect(
      verifySameOrigin(
        new Request("https://marraapp.uz/api/teams", {
          method: "POST",
          headers: {
            host: "marraapp.uz",
            origin: "http://marraapp.uz",
          },
        })
      )
    ).toBe(false);

    // 3. Cross-subdomain Sec-Fetch-Site: same-site blocked
    expect(
      verifySameOrigin(
        new Request("https://marraapp.uz/api/teams", {
          method: "POST",
          headers: {
            host: "marraapp.uz",
            origin: "https://sub.marraapp.uz",
            "sec-fetch-site": "same-site",
          },
        })
      )
    ).toBe(false);

    // 4. Headerless POST with ambient session cookie (no-referrer form CSRF) blocked
    env.NODE_ENV = "test";
    delete env.APP_URL;
    expect(
      verifySameOrigin(
        new Request("http://localhost:3000/api/teams", {
          method: "POST",
          headers: {
            host: "localhost:3000",
            cookie: `bsl_session=${"a".repeat(64)}`,
          },
        })
      )
    ).toBe(false);

    // 5. Headerless POST in production blocked even without cookie
    env.NODE_ENV = "production";
    expect(
      verifySameOrigin(
        new Request("https://marraapp.uz/api/auth/login", {
          method: "POST",
          headers: { host: "marraapp.uz" },
        })
      )
    ).toBe(false);
  });

  it("aborts oversized streaming request bodies without Content-Length and rejects HTML form Content-Types", async () => {
    let pulledChunks = 0;
    const chunkedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulledChunks += 1;
        controller.enqueue(new Uint8Array(16 * 1024));
        if (pulledChunks >= 20) {
          controller.close();
        }
      },
    });

    const streamReq = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      body: chunkedStream,
      // @ts-expect-error duplex is required by Node/Undici for streaming Request bodies
      duplex: "half",
    });

    await expect(readBoundedBytes(streamReq, 32 * 1024)).rejects.toMatchObject({
      statusCode: 413,
    });
    // Aborted on chunk #3 instead of buffering all 20 chunks!
    expect(pulledChunks).toBeLessThanOrEqual(4);

    // Rejects HTML form-encoded CSRF Content-Types with 415
    const formReq = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: '{"name":"spoof"}',
    });
    await expect(readBoundedJson(formReq)).rejects.toMatchObject({
      statusCode: 415,
    });

    const textCookieReq = new Request("http://localhost:3000/api/teams", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        origin: "http://localhost:3000",
      },
      body: '{"name":"spoof"}',
    });
    await expect(readBoundedJson(textCookieReq)).rejects.toMatchObject({
      statusCode: 415,
    });
  });

  it("enforces Secure cookie flag in production HTTPS/Vercel even behind internal HTTP hops or spoofed X-Forwarded-Proto", () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";
    env.APP_URL = "https://marraapp.uz";
    delete env.BSL_DEMO_MODE;

    const internalHttpHop = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
    });
    expect(shouldUseSecureCookie(internalHttpHop)).toBe(true);

    const spoofedFirstHop = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
      headers: { "x-forwarded-proto": "http, https" },
    });
    expect(shouldUseSecureCookie(spoofedFirstHop)).toBe(true);
  });

  it("fails closed in production when MAIL_TRANSPORT is not smtp and BSL_DEMO_MODE is disabled", async () => {
    await expect(
      sendMail(
        {
          to: "admin@marraapp.uz",
          subject: "Invite",
          text: "Token",
          html: "<p>Token</p>",
          category: "invitation",
        },
        {
          NODE_ENV: "production",
          BSL_DEMO_MODE: "false",
        } as unknown as NodeJS.ProcessEnv
      )
    ).rejects.toThrow(/MAIL_TRANSPORT=smtp must be configured in production/i);
  });

  it("isolates protected account rate-limit buckets from IP floods, fails closed on incomplete prod Redis config, and sanitizes client IPs", () => {
    const store = new MemoryRateLimitStore();

    // Exhaust account bucket (max 2)
    expect(
      store.consumeSync("login:email:victim@marraapp.uz:198.51.100.7", 2, 60_000)
        .allowed
    ).toBe(true);
    expect(
      store.consumeSync("login:email:victim@marraapp.uz:198.51.100.7", 2, 60_000)
        .allowed
    ).toBe(true);
    expect(
      store.consumeSync("login:email:victim@marraapp.uz:198.51.100.7", 2, 60_000)
        .allowed
    ).toBe(false);

    // Flood 6,000 spoofed IP buckets -> must NOT evict protected login:email bucket!
    for (let i = 0; i < 6_000; i += 1) {
      store.consumeSync(`login:203.0.113.${i}`, 30, 60_000);
    }

    expect(
      store.consumeSync("login:email:victim@marraapp.uz:198.51.100.7", 2, 60_000)
        .allowed
    ).toBe(false);

    // Production Redis backend without credentials fails closed
    expect(() =>
      getRateLimitStore({
        NODE_ENV: "production",
        BSL_RATE_LIMIT_BACKEND: "redis",
      } as unknown as NodeJS.ProcessEnv)
    ).toThrow(/REDIS_REST_URL and REDIS_REST_TOKEN/);

    // IP extraction selects rightmost trusted XFF hop, strips port, and rejects non-IP strings
    const spoofedHeaders = new Headers({
      "x-forwarded-for": "1.2.3.4, 198.51.100.42:51234",
    });
    expect(getClientIpFromHeaders(spoofedHeaders, {} as NodeJS.ProcessEnv)).toBe(
      "198.51.100.42"
    );

    const maliciousHeaders = new Headers({
      "x-forwarded-for": "'; DROP TABLE audit_logs; --",
    });
    expect(
      getClientIpFromHeaders(maliciousHeaders, {} as NodeJS.ProcessEnv)
    ).toBe("unknown");
  });

  it("verifies async scrypt parity, structural PNG/polyglot checks, S3 logo extraction, and tournament/placement schemas", async () => {
    const syncHash = hashPassword("StrongPass2026!");
    expect(await verifyPasswordAsync("StrongPass2026!", syncHash)).toBe(true);
    expect(await verifyPasswordAsync("WrongPass2026!", syncHash)).toBe(false);

    const asyncHash = await hashPasswordAsync("AsyncSecret2026!");
    expect(verifyPassword("AsyncSecret2026!", asyncHash)).toBe(true);

    // Valid complete 1x1 PNG passes
    expect(validateSafeImageBytes(VALID_1X1_PNG).ok).toBe(true);

    // Truncated PNG (missing IEND) fails
    expect(validateSafeImageBytes(VALID_1X1_PNG.slice(0, 30)).ok).toBe(false);

    // PNG header + embedded <script> polyglot fails
    const polyglot = new Uint8Array(VALID_1X1_PNG.length + 32);
    polyglot.set(VALID_1X1_PNG.slice(0, 33), 0);
    polyglot.set(new TextEncoder().encode("<script>alert(1)</script>"), 33);
    polyglot.set(VALID_1X1_PNG.slice(-12), polyglot.length - 12);
    expect(validateSafeImageBytes(polyglot).ok).toBe(false);

    // S3 managed logo filename extraction
    const logoUuid = `${crypto.randomUUID()}.png`;
    expect(
      extractManagedLogoFilename(
        `https://cdn.marraapp.uz/banks/${logoUuid}`,
        {
          BSL_S3_PUBLIC_BASE_URL: "https://cdn.marraapp.uz",
          BSL_S3_KEY_PREFIX: "banks",
        } as unknown as NodeJS.ProcessEnv
      )
    ).toBe(logoUuid);

    // Tournament initial/update status restrictions & duplicate placement rank rejection
    const seasonId = crypto.randomUUID();
    expect(
      createTournamentSchema.safeParse({
        seasonId,
        name: "Pre-completed Cup",
        status: "COMPLETED",
      }).success
    ).toBe(false);
    expect(
      updateTournamentSchema.safeParse({ status: "CANCELLED" }).success
    ).toBe(false);
    expect(
      academicPlacementsSchema.safeParse({
        placements: [
          { organizationId: crypto.randomUUID(), placement: 1 },
          { organizationId: crypto.randomUUID(), placement: 1 },
        ],
      }).success
    ).toBe(false);
  });
});
