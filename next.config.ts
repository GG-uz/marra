import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

function buildCspDirectives(isProd: boolean): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline'",
    isProd
      ? "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com",
    // Cloudflare Turnstile runs its check in an iframe.
    "frame-src https://challenges.cloudflare.com",
    // cloudflareinsights.com: the visit counter (visit-counter.tsx).
    "connect-src 'self' https://cloudflareinsights.com",
  ].join("; ");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.lhr.life",
    "*.devtunnels.ms",
  ],
  output:
    process.env.NEXT_OUTPUT_STANDALONE === "true" ? "standalone" : undefined,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingExcludes: {
    "*": ["./.data/**", "./docs/**", "./test-results/**"],
  },
  // Only next/image (brand artwork) goes through the optimizer; uploaded
  // logos and match photos stay plain <img> from our own upload route.
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2678400, // 31 days: the brand files never change in place
  },
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const securityHeaders = [
      { key: "Content-Security-Policy", value: buildCspDirectives(isProd) },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-DNS-Prefetch-Control", value: "off" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      ...(isProd
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];

    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

// Source maps are uploaded only when SENTRY_AUTH_TOKEN, SENTRY_ORG and
// SENTRY_PROJECT are set (Vercel); then removed from the public build.
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  // We have our own tunnel (/api/sentry-tunnel). Without this, Vercel builds
  // generate src/app/sentry-tunnel/route.js, which forwards visitor IPs and
  // fails our strict type check.
  tunnelRoute: false,
});
