import { afterEach, describe, expect, it } from "vitest";
import { ensureDbReady, resolveDatabaseUrl } from "@/lib/db/client";
import { handleApiError } from "@/lib/http";
import { validateSafeImageBytes } from "@/lib/security/upload";
import {
  DEFAULT_PRODUCTION_SITE_URL,
  resolveSiteBaseUrl,
} from "@/lib/site-url";
import robots from "@/app/robots";
import nextConfig from "../../next.config";

const SAVED_ENV = {
  APP_URL: process.env.APP_URL,
  VERCEL_BRANCH_URL: process.env.VERCEL_BRANCH_URL,
  VERCEL_URL: process.env.VERCEL_URL,
  DATABASE_URL: process.env.DATABASE_URL,
  BSL_PGLITE_DIR: process.env.BSL_PGLITE_DIR,
  BSL_RUNTIME_DATABASE_URL: process.env.BSL_RUNTIME_DATABASE_URL,
  MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
  NODE_ENV: process.env.NODE_ENV,
  RENDER: process.env.RENDER,
};

function restoreEnv() {
  const env = process.env as Record<string, string | undefined>;
  for (const [key, value] of Object.entries(SAVED_ENV)) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

describe("Production Site URL, Robots, and DB Connection Resolution", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("resolves canonical site URL from APP_URL -> VERCEL_* -> https://marraapp.uz", () => {
    delete process.env.APP_URL;
    delete process.env.VERCEL_BRANCH_URL;
    delete process.env.VERCEL_URL;
    expect(resolveSiteBaseUrl().origin).toBe(DEFAULT_PRODUCTION_SITE_URL);
    expect(resolveSiteBaseUrl().origin).toBe("https://marraapp.uz");

    process.env.VERCEL_URL = "marra-preview.vercel.app";
    expect(resolveSiteBaseUrl().origin).toBe("https://marra-preview.vercel.app");

    process.env.VERCEL_BRANCH_URL = "marra-staging.vercel.app";
    expect(resolveSiteBaseUrl().origin).toBe("https://marra-staging.vercel.app");

    process.env.APP_URL = "https://marraapp.uz/some/path";
    expect(resolveSiteBaseUrl().origin).toBe("https://marraapp.uz");
  });

  it("generates robots.txt pointing to canonical sitemap and disallowing private consoles", () => {
    delete process.env.APP_URL;
    delete process.env.VERCEL_BRANCH_URL;
    delete process.env.VERCEL_URL;

    const config = robots();
    expect(config.sitemap).toBe("https://marraapp.uz/sitemap.xml");
    expect(config.host).toBe("https://marraapp.uz");

    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    expect(rule?.allow).toEqual(["/", "/api/uploads/"]);
    expect(rule?.disallow).toEqual(
      expect.arrayContaining([
        "/api/",
        "/admin",
        "/organizer",
        "/dashboard",
        "/reset-password",
      ])
    );
  });

  it("resolves BSL_RUNTIME_DATABASE_URL with clean fallback to DATABASE_URL without breaking migration or direct admin scripts", () => {
    delete process.env.DATABASE_URL;
    delete process.env.BSL_RUNTIME_DATABASE_URL;
    delete process.env.MIGRATION_DATABASE_URL;
    expect(resolveDatabaseUrl()).toBe("");

    process.env.DATABASE_URL = "postgres://primary/marra";
    expect(resolveDatabaseUrl()).toBe("postgres://primary/marra");
    expect(resolveDatabaseUrl({ runMigrations: true })).toBe(
      "postgres://primary/marra"
    );
    expect(resolveDatabaseUrl({ preferDirect: true })).toBe(
      "postgres://primary/marra"
    );

    process.env.BSL_RUNTIME_DATABASE_URL = "postgres://bsl_app/marra";
    expect(resolveDatabaseUrl()).toBe("postgres://bsl_app/marra");
    // Migration & direct admin scripts must NEVER silently pick least-privilege runtime URL when DATABASE_URL is available
    expect(resolveDatabaseUrl({ runMigrations: true })).toBe(
      "postgres://primary/marra"
    );
    expect(resolveDatabaseUrl({ preferDirect: true })).toBe(
      "postgres://primary/marra"
    );

    process.env.MIGRATION_DATABASE_URL = "postgres://bsl_migrator/marra";
    expect(resolveDatabaseUrl()).toBe("postgres://bsl_app/marra");
    expect(resolveDatabaseUrl({ runMigrations: true })).toBe(
      "postgres://bsl_migrator/marra"
    );
    expect(resolveDatabaseUrl({ preferDirect: true })).toBe(
      "postgres://bsl_migrator/marra"
    );
  });

  it("refuses to start on Render with an empty throwaway database when DATABASE_URL is missing", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.BSL_RUNTIME_DATABASE_URL;
    process.env.RENDER = "true";
    process.env.BSL_PGLITE_DIR = "memory://";

    await expect(ensureDbReady()).rejects.toThrow(/DATABASE_URL must be configured/);
  });

  it("enforces production security headers (including HSTS and poweredByHeader: false)", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";

    const rules = await nextConfig.headers?.();
    const rootHeaders = rules?.[0]?.headers ?? [];
    const headerMap = new Map(rootHeaders.map((h) => [h.key, h.value]));

    expect(headerMap.get("X-Frame-Options")).toBe("DENY");
    expect(headerMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headerMap.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(headerMap.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()"
    );
    expect(headerMap.get("Strict-Transport-Security")).toBe(
      "max-age=31536000; includeSubDomains"
    );
    expect(headerMap.get("Content-Security-Policy")).not.toContain(
      "'unsafe-eval'"
    );
  });

  it("sanitizes PostgreSQL conflict constraint names and unexpected errors in production", async () => {
    const env = process.env as Record<string, string | undefined>;
    env.NODE_ENV = "production";

    const conflictRes = handleApiError({
      code: "23505",
      constraint: "users_email_unique_idx",
      detail: "Key (email)=(secret@marraapp.uz) already exists.",
    });
    expect(conflictRes.status).toBe(409);
    const conflictBody = (await conflictRes.json()) as Record<string, unknown>;
    expect(conflictBody).toEqual({ error: "Duplicate record conflict" });
    expect("constraint" in conflictBody).toBe(false);

    const internalRes = handleApiError(
      new Error("FATAL: password authentication failed for user bsl_app")
    );
    expect(internalRes.status).toBe(500);
    const internalBody = (await internalRes.json()) as Record<string, unknown>;
    expect(internalBody).toEqual({ error: "Internal server error" });
  });

  it("rejects executable SVG/HTML payloads and oversized images in upload validation", () => {
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'
    );
    expect(validateSafeImageBytes(svgBytes).ok).toBe(false);

    const htmlBytes = new TextEncoder().encode(
      "<!DOCTYPE html><html><script>alert(1)</script></html>"
    );
    expect(validateSafeImageBytes(htmlBytes).ok).toBe(false);

    const oversized = new Uint8Array(1024 * 1024 + 1);
    oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(validateSafeImageBytes(oversized).ok).toBe(false);
  });
});
