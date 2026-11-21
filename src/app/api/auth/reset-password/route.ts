import { NextResponse } from "next/server";
import { confirmPasswordResetTx } from "@/lib/auth/onboarding";
import { buildClearedSessionCookieOptions } from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { resetPasswordSchema } from "@/lib/validation/schemas";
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

    const input = resetPasswordSchema.parse(await readBoundedJson(request));

    await confirmPasswordResetTx({
      token: input.token,
      password: input.password,
      ipAddress: ip,
    });

    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
    const opts = buildClearedSessionCookieOptions(request);
    response.cookies.set(opts.name, "", opts);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
