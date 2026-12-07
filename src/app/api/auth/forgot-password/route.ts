import { NextResponse } from "next/server";
import { requestPasswordResetTx } from "@/lib/auth/onboarding";
import { getAppBaseUrl } from "@/lib/mail/mailer";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { assertTurnstile } from "@/lib/security/turnstile";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const ipRl = await checkRateLimitAsync(
      `pwd-reset-ip:${ip}`,
      10,
      10 * 60_000
    );
    if (!ipRl.allowed) {
      throw new HttpError(
        `Too many password reset requests. Retry in ${ipRl.retryAfterSeconds}s`,
        429
      );
    }

    const body = await readBoundedJson(request);
    await assertTurnstile(body, ip, "forgot");
    const input = forgotPasswordSchema.parse(body);
    const normalizedEmail = input.email.toLowerCase();

    const [emailIpRl, emailGlobalRl] = await Promise.all([
      checkRateLimitAsync(
        `pwd-reset-email:${normalizedEmail}:${ip}`,
        3,
        15 * 60_000
      ),
      checkRateLimitAsync(
        `pwd-reset-email:${normalizedEmail}`,
        8,
        15 * 60_000
      ),
    ]);
    if (emailIpRl.allowed && emailGlobalRl.allowed) {
      await requestPasswordResetTx({
        email: normalizedEmail,
        baseUrl: getAppBaseUrl(request),
        ipAddress: ip,
      });
    }

    // Strict anti-enumeration: identical 200 OK response regardless of whether email exists
    return NextResponse.json(
      {
        ok: true,
        message:
          "If an active account matches this email, password reset instructions have been sent.",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
