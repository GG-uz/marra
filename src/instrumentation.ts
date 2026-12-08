import * as Sentry from "@sentry/nextjs";
import {
  sharedSentryOptions,
  withoutSessionIntegrations,
} from "@/lib/observability/sentry-options";

export function register() {
  Sentry.init({
    ...sharedSentryOptions,
    integrations: (defaults) => {
      const kept = withoutSessionIntegrations(defaults);
      // Node.js: keep request isolation, but no per-request sessions.
      return process.env.NEXT_RUNTIME === "nodejs" && "httpIntegration" in Sentry
        ? [...kept, Sentry.httpIntegration({ sessions: false })]
        : kept;
    },
  });
}

// Errors in Server Components, Route Handlers, Server Actions and the proxy.
export const onRequestError = Sentry.captureRequestError;
