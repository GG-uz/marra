import { scrubBreadcrumb, scrubEvent } from "@/lib/observability/sentry-scrub";

/**
 * One DSN for browser and server. Without it Sentry stays off (local dev,
 * tests, previews nobody configured).
 */
export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;

/** Path of the tunnel route: browser reports go to our own domain first. */
export const SENTRY_TUNNEL_PATH = "/api/sentry-tunnel";

/** Release-health sessions carry the visitor's IP; we only want errors. */
const SESSION_INTEGRATIONS = new Set(["BrowserSession", "ProcessSession"]);

export function withoutSessionIntegrations<T extends { name: string }>(
  integrations: T[],
): T[] {
  return integrations.filter((i) => !SESSION_INTEGRATIONS.has(i.name));
}

/** Options shared by the browser, Node.js and Edge SDKs. */
export const sharedSentryOptions = {
  dsn: SENTRY_DSN,
  enabled: Boolean(SENTRY_DSN),
  environment:
    process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
  // Errors only: no performance tracing, no session replay, no sessions.
  tracesSampleRate: 0,
  sendDefaultPii: false,
  sendClientReports: false,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
};
