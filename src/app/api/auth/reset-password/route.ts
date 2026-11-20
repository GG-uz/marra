import { NextResponse } from "next/server";
import { confirmPasswordResetTx } from "@/lib/auth/onboarding";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { resetPasswordSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(
      `pwd-reset-confirm:${ip}`,
      10,
      10 * 60_000
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many attempts. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const input = resetPasswordSchema.parse(await request.json());

    await confirmPasswordResetTx({
      token: input.token,
      password: input.password,
      ipAddress: ip,
    });

    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
