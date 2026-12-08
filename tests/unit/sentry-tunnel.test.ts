import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DSN = "https://pubkey@o1.ingest.sentry.io/42";

function envelope(dsn: string) {
  return `${JSON.stringify({ dsn })}\n{"type":"event"}\n{}`;
}

async function loadRoute() {
  vi.resetModules();
  return import("@/app/api/sentry-tunnel/route");
}

describe("sentry tunnel route", () => {
  const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  it("forwards our envelopes without the visitor's headers", async () => {
    const { POST } = await loadRoute();
    const res = await POST(
      new Request("https://marraapp.uz/api/sentry-tunnel", {
        method: "POST",
        body: envelope(DSN),
        headers: { cookie: "bsl_session=s", "x-forwarded-for": "1.2.3.4" },
      }),
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://o1.ingest.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=pubkey",
    );
    expect(init.headers).toEqual({
      "content-type": "application/x-sentry-envelope",
    });
  });

  it("rejects envelopes for another DSN", async () => {
    const { POST } = await loadRoute();
    const res = await POST(
      new Request("https://marraapp.uz/api/sentry-tunnel", {
        method: "POST",
        body: envelope("https://evil@attacker.example/1"),
      }),
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is off without a DSN", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    const { POST } = await loadRoute();
    const res = await POST(
      new Request("https://marraapp.uz/api/sentry-tunnel", {
        method: "POST",
        body: envelope(DSN),
      }),
    );
    expect(res.status).toBe(404);
  });
});
