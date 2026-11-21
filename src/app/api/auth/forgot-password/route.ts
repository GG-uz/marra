import { NextResponse } from "next/server";
import { requestPasswordResetTx } from "@/lib/auth/onboarding";
import { getAppBaseUrl } from "@/lib/mail/mailer";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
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

    const input = forgotPasswordSchema.parse(await readBoundedJson(request));
    const normalizedEmail = input.email.toLowerCase();

    const emailRl = await checkRateLimitAsync(
      `pwd-reset-email:${normalizedEmail}`,
      5,
      15 * 60_000
    );
    if (emailRl.allowed) {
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
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
