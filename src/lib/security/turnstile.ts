import { HttpError } from "@/lib/http";

/**
 * Cloudflare Turnstile: proves a human submitted the login, registration or
 * password-reset form. Active only when BOTH keys are configured, so the
 * site keeps working before the keys exist and a half-configured deploy
 * (secret without a widget) never locks everyone out.
 */
export type TurnstileAction = "login" | "register" | "forgot";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const TURNSTILE_FAILED = "Anti-bot check failed. Please try again";
export const TURNSTILE_UNAVAILABLE = "Anti-bot check is unavailable. Please try again";

export function isTurnstileEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.TURNSTILE_SECRET_KEY && env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

function readToken(body: unknown): string {
  if (body && typeof body === "object" && "turnstileToken" in body) {
    const token = (body as { turnstileToken?: unknown }).turnstileToken;
    if (typeof token === "string") return token;
  }
  return "";
}

/** Throws a 400 unless the request carries a fresh token for this action. */
export async function assertTurnstile(
  body: unknown,
  ip: string,
  action: TurnstileAction,
  fetchImpl: typeof fetch = fetch
): Promise<void> {
  if (!isTurnstileEnabled()) return;

  const token = readToken(body);
  // Tokens are at most 2048 characters (Cloudflare docs).
  if (!token || token.length > 2048) throw new HttpError(TURNSTILE_FAILED, 400);

  const form = new URLSearchParams({
    secret: process.env.TURNSTILE_SECRET_KEY!,
    response: token,
  });
  if (ip && ip !== "unknown") form.set("remoteip", ip);

  let result: { success?: boolean; action?: string };
  try {
    const res = await fetchImpl(VERIFY_URL, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    result = (await res.json()) as { success?: boolean; action?: string };
  } catch {
    throw new HttpError(TURNSTILE_UNAVAILABLE, 503);
  }

  // A token issued for another form must not unlock this one.
  if (!result.success || (result.action && result.action !== action)) {
    throw new HttpError(TURNSTILE_FAILED, 400);
  }
}
