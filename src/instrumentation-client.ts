import type { captureRouterTransitionStart } from "@sentry/nextjs";
import {
  SENTRY_DSN,
  SENTRY_TUNNEL_PATH,
  sharedSentryOptions,
  withoutSessionIntegrations,
} from "@/lib/observability/sentry-options";

// Sentry (~80 KiB) loads after the page is idle instead of with the first
// bundle, so it no longer slows the first paint. Trade-off: an error thrown
// in the first second or two of a visit is not reported.
let captureTransition: typeof captureRouterTransitionStart | undefined;

function loadSentry() {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      ...sharedSentryOptions,
      integrations: withoutSessionIntegrations,
      // Same-origin, so the CSP stays `connect-src 'self'` and ad blockers
      // don't swallow the reports.
      tunnel: SENTRY_TUNNEL_PATH,
    });
    captureTransition = Sentry.captureRouterTransitionStart;
  });
}

if (SENTRY_DSN && typeof window !== "undefined") {
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(loadSentry, { timeout: 4000 });
  } else {
    setTimeout(loadSentry, 2000);
  }
}

export function onRouterTransitionStart(
  ...args: Parameters<typeof captureRouterTransitionStart>
) {
  captureTransition?.(...args);
}
