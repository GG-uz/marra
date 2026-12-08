import * as Sentry from "@sentry/nextjs";
import {
  SENTRY_TUNNEL_PATH,
  sharedSentryOptions,
  withoutSessionIntegrations,
} from "@/lib/observability/sentry-options";

Sentry.init({
  ...sharedSentryOptions,
  integrations: withoutSessionIntegrations,
  // Same-origin, so the CSP stays `connect-src 'self'` and ad blockers
  // don't swallow the reports.
  tunnel: SENTRY_TUNNEL_PATH,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
