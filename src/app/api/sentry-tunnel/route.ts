import { SENTRY_DSN } from "@/lib/observability/sentry-options";

const MAX_ENVELOPE_BYTES = 256 * 1024;

/**
 * Forwards browser error reports to Sentry from our own domain. Only
 * envelopes for our DSN pass, and only the body goes on: no cookies, no
 * visitor IP or user agent (the SDK's own tunnel forwards the IP).
 */
export async function POST(request: Request) {
  if (!SENTRY_DSN) return new Response(null, { status: 404 });

  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_ENVELOPE_BYTES) {
    return new Response(null, { status: 413 });
  }

  // The first line of an envelope is a JSON header naming the DSN.
  const head = new TextDecoder().decode(body.slice(0, 4096)).split("\n")[0] ?? "";
  let dsn: unknown;
  try {
    dsn = (JSON.parse(head) as { dsn?: unknown }).dsn;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (dsn !== SENTRY_DSN) return new Response(null, { status: 403 });

  const url = new URL(SENTRY_DSN);
  const segments = url.pathname.split("/").filter(Boolean);
  const projectId = segments.pop();
  const prefix = segments.length ? `/${segments.join("/")}` : "";
  const upstream = `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/?sentry_version=7&sentry_key=${encodeURIComponent(url.username)}`;

  try {
    const response = await fetch(upstream, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope" },
      body,
    });
    return new Response(null, { status: response.status });
  } catch {
    return new Response(null, { status: 502 });
  }
}
