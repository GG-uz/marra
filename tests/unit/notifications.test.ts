import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDevSmsOutbox,
  clearEskizTokenCache,
  getDevSmsOutbox,
  maskPhone,
  normalizeUzPhone,
  sendSms,
  SMS_PER_PHONE_PER_DAY,
} from "@/lib/notifications/sms";
import { resetRateLimiter } from "@/lib/security/rate-limit";

describe("MARRA SMS provider — normalization, PII masking & Eskiz API", () => {
  beforeEach(() => {
    resetRateLimiter();
    clearDevSmsOutbox();
    clearEskizTokenCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearDevSmsOutbox();
  });

  it("normalizes Uzbekistan phone numbers to +998XXXXXXXXX and rejects invalid input", () => {
    expect(normalizeUzPhone("+998 90 123 45 67")).toBe("+998901234567");
    expect(normalizeUzPhone("998901234567")).toBe("+998901234567");
    expect(normalizeUzPhone("8 998 90 123 45 67")).toBe("+998901234567");
    expect(normalizeUzPhone("901234567")).toBe("+998901234567");
    expect(normalizeUzPhone("  +998(93)555-44-33 ")).toBe("+998935554433");

    expect(normalizeUzPhone(undefined)).toBeNull();
    expect(normalizeUzPhone(null)).toBeNull();
    expect(normalizeUzPhone("")).toBeNull();
    expect(normalizeUzPhone("12345")).toBeNull();
    expect(normalizeUzPhone("+7 999 123 45 67")).toBeNull();
    expect(normalizeUzPhone("+998 90 123")).toBeNull();
  });

  it("masks production phone numbers in log mode and skips invalid phones cleanly", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const record = await sendSms(
      {
        to: "+998 90 123 45 67",
        text: "MARRA test message",
        category: "application_submitted",
      },
      { SMS_TRANSPORT: "log", NODE_ENV: "production" }
    );

    expect(record?.to).toBe("+99890***4567");
    expect(maskPhone("+998 90 123 45 67")).toBe("+99890***4567");
    expect(getDevSmsOutbox()).toHaveLength(1);
    expect(infoSpy).toHaveBeenCalledTimes(1);
    const logged = String(infoSpy.mock.calls[0]![0]);
    expect(logged).toContain("+99890***4567");
    expect(logged).not.toContain("998901234567");

    const skipped = await sendSms(
      { to: "not-a-phone", text: "skip", category: "application_submitted" },
      { SMS_TRANSPORT: "log", NODE_ENV: "production" }
    );
    expect(skipped).toBeNull();
    expect(getDevSmsOutbox()).toHaveLength(1);
  });

  it("caps texts per phone per day so the gateway cannot be abused", async () => {
    const env = { SMS_TRANSPORT: "log", NODE_ENV: "test" } as NodeJS.ProcessEnv;
    const send = (to: string) =>
      sendSms({ to, text: "cap", category: "admin_alert" }, env);
    for (let i = 0; i < SMS_PER_PHONE_PER_DAY; i++) {
      expect(await send("+998 93 111 22 33")).not.toBeNull();
    }
    expect(await send("+998931112233")).toBeNull();
    // Another number is not affected.
    expect(await send("+998 93 111 22 44")).not.toBeNull();
  });

  it("authenticates with Eskiz, caches the Bearer token and sends via the API", async () => {
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        const target = String(url);
        if (target.endsWith("/auth/login")) {
          return new Response(JSON.stringify({ data: { token: "token-1" } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (target.endsWith("/message/sms/send")) {
          const body = JSON.parse(String(init?.body ?? "{}"));
          expect(body.mobile_phone).toBe("998901234567");
          expect(body.from).toBe("4546");
          return new Response(JSON.stringify({ status: "success" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        throw new Error(`Unexpected URL: ${target}`);
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      SMS_TRANSPORT: "eskiz",
      ESKIZ_EMAIL: "sms@marraapp.uz",
      ESKIZ_PASSWORD: "secret",
      ESKIZ_FROM: "4546",
      NODE_ENV: "test" as const,
    };

    const first = await sendSms(
      { to: "+998901234567", text: "one", category: "challenge_created" },
      env
    );
    expect(first?.transport).toBe("eskiz");

    const second = await sendSms(
      { to: "+998901234567", text: "two", category: "challenge_created" },
      env
    );
    expect(second?.transport).toBe("eskiz");

    // 1 login + 2 sends: the cached token is reused across sends.
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sendCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith("/message/sms/send")
    );
    for (const [, init] of sendCalls) {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer token-1");
    }
    expect(getDevSmsOutbox()).toHaveLength(0);
  });

  it("refreshes the cached token exactly once on HTTP 401 and retries the send", async () => {
    let loginCount = 0;
    let sendCount = 0;
    let rejectNextSend = false;

    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        const target = String(url);
        if (target.endsWith("/auth/login")) {
          loginCount += 1;
          return new Response(
            JSON.stringify({ data: { token: `token-${loginCount}` } }),
            { status: 200 }
          );
        }
        if (target.endsWith("/message/sms/send")) {
          sendCount += 1;
          const headers = init?.headers as Record<string, string>;
          if (rejectNextSend && headers.Authorization === "Bearer token-1") {
            rejectNextSend = false;
            return new Response(JSON.stringify({ message: "Unauthorized" }), {
              status: 401,
            });
          }
          return new Response(JSON.stringify({ status: "success" }), {
            status: 200,
          });
        }
        throw new Error(`Unexpected URL: ${target}`);
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const env = {
      SMS_TRANSPORT: "eskiz",
      ESKIZ_EMAIL: "sms@marraapp.uz",
      ESKIZ_PASSWORD: "secret",
      ESKIZ_FROM: "4546",
      NODE_ENV: "test" as const,
    };

    await sendSms(
      { to: "+998901234567", text: "warm", category: "challenge_created" },
      env
    );
    expect(loginCount).toBe(1);

    rejectNextSend = true;
    const refreshed = await sendSms(
      { to: "+998901234567", text: "retry", category: "challenge_created" },
      env
    );

    expect(refreshed?.transport).toBe("eskiz");
    expect(loginCount).toBe(2);
    // warm send + rejected send + retried send
    expect(sendCount).toBe(3);

    const retryCall = fetchMock.mock.calls.at(-1)!;
    const retryHeaders = retryCall[1]?.headers as Record<string, string>;
    expect(retryHeaders.Authorization).toBe("Bearer token-2");
  });
});
