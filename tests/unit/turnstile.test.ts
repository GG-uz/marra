import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/http";
import { assertTurnstile, isTurnstileEnabled } from "@/lib/security/turnstile";

const SITE = "NEXT_PUBLIC_TURNSTILE_SITE_KEY";
const SECRET = "TURNSTILE_SECRET_KEY";

function cloudflare(reply: object) {
  return vi.fn(async () => new Response(JSON.stringify(reply))) as unknown as typeof fetch;
}

describe("Cloudflare Turnstile server check", () => {
  afterEach(() => {
    delete process.env[SITE];
    delete process.env[SECRET];
  });

  it("is off until both keys are configured", async () => {
    expect(isTurnstileEnabled()).toBe(false);
    process.env[SECRET] = "secret";
    expect(isTurnstileEnabled()).toBe(false);
    const fetchImpl = cloudflare({ success: false });
    await expect(assertTurnstile({}, "1.2.3.4", "login", fetchImpl)).resolves.toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  describe("when enabled", () => {
    function enable() {
      process.env[SITE] = "site";
      process.env[SECRET] = "secret";
    }

    it("rejects a request without a token", async () => {
      enable();
      await expect(assertTurnstile({}, "1.2.3.4", "login", cloudflare({ success: true }))).rejects.toBeInstanceOf(HttpError);
    });

    it("accepts a token Cloudflare confirms for the same action", async () => {
      enable();
      const fetchImpl = cloudflare({ success: true, action: "login" });
      await expect(
        assertTurnstile({ turnstileToken: "tok" }, "1.2.3.4", "login", fetchImpl)
      ).resolves.toBeUndefined();
      const body = (fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1].body as URLSearchParams;
      expect(body.get("response")).toBe("tok");
      expect(body.get("remoteip")).toBe("1.2.3.4");
    });

    it("rejects a failed token and a token issued for another form", async () => {
      enable();
      await expect(
        assertTurnstile({ turnstileToken: "tok" }, "ip", "login", cloudflare({ success: false }))
      ).rejects.toMatchObject({ statusCode: 400 });
      await expect(
        assertTurnstile({ turnstileToken: "tok" }, "ip", "register", cloudflare({ success: true, action: "login" }))
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("fails closed with 503 when Cloudflare is unreachable", async () => {
      enable();
      const down = vi.fn(async () => {
        throw new Error("network");
      }) as unknown as typeof fetch;
      await expect(
        assertTurnstile({ turnstileToken: "tok" }, "ip", "forgot", down)
      ).rejects.toMatchObject({ statusCode: 503 });
    });
  });
});
