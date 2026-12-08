import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/nextjs";
import {
  scrubBreadcrumb,
  scrubEvent,
  scrubText,
  scrubUrl,
} from "@/lib/observability/sentry-scrub";

describe("sentry scrubbing", () => {
  it("hides e-mails and Uzbek phone numbers", () => {
    expect(scrubText("duplicate key (email)=(ali@bank.uz)")).toBe(
      "duplicate key (email)=([email])",
    );
    expect(scrubText("call +998 90 123 45 67 or 998901234567")).toBe(
      "call [phone] or [phone]",
    );
  });

  it("keeps UUIDs and ordinary numbers", () => {
    const id = "3f2b6c1e-1234-4567-8901-123456789012";
    expect(scrubText(`match ${id} not found`)).toBe(`match ${id} not found`);
    expect(scrubText("score 3:2 at minute 90")).toBe("score 3:2 at minute 90");
  });

  it("hides link tokens and drops query strings", () => {
    expect(scrubUrl("https://marraapp.uz/reset-password/abc123?x=1")).toBe(
      "https://marraapp.uz/reset-password/[token]",
    );
    expect(scrubUrl("/api/auth/invite/tok_9#frag")).toBe(
      "/api/auth/invite/[token]",
    );
  });

  it("strips user, cookies, body and extra from events", () => {
    const event = scrubEvent({
      type: undefined,
      user: { id: "1", email: "a@b.uz", ip_address: "1.2.3.4" },
      server_name: "host",
      request: {
        url: "https://marraapp.uz/invite/secret?ref=1",
        method: "POST",
        cookies: { bsl_session: "s" },
        data: { password: "p" },
        headers: { cookie: "bsl_session=s", "user-agent": "UA" },
      },
      exception: { values: [{ type: "Error", value: "bad a@b.uz" }] },
      extra: { body: "x" },
      breadcrumbs: [
        { category: "console", message: "a@b.uz" },
        { category: "navigation", data: { from: "/invite/t1", to: "/?q=1" } },
      ],
    } as ErrorEvent);

    expect(event.user).toBeUndefined();
    expect(event.server_name).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.request).toEqual({
      method: "POST",
      url: "https://marraapp.uz/invite/[token]",
      headers: { "user-agent": "UA" },
    });
    expect(event.exception?.values?.[0]?.value).toBe("bad [email]");
    expect(event.breadcrumbs).toEqual([
      { category: "navigation", data: { from: "/invite/[token]", to: "/" } },
    ]);
  });

  it("drops console breadcrumbs", () => {
    expect(scrubBreadcrumb({ category: "console", message: "x" })).toBeNull();
  });
});
