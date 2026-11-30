export const DEFAULT_PRODUCTION_SITE_URL = "https://marraapp.uz";

/**
 * Resolves the canonical public origin for metadataBase, sitemap.xml, and robots.txt.
 * Priority: APP_URL -> VERCEL_BRANCH_URL / VERCEL_URL -> https://marraapp.uz.
 */
export function resolveSiteBaseUrl(): URL {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return new URL(parsed.origin);
      }
    } catch {
      // fall through to Vercel / production default
    }
  }

  const vercelHost =
    process.env.VERCEL_BRANCH_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    try {
      const parsed = new URL(
        vercelHost.startsWith("http") ? vercelHost : `https://${vercelHost}`
      );
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return new URL(parsed.origin);
      }
    } catch {
      // fall through to production default
    }
  }

  return new URL(DEFAULT_PRODUCTION_SITE_URL);
}
