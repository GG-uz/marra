import { NextResponse } from "next/server";
import { inspectPasswordResetToken } from "@/lib/auth/onboarding";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { handleApiError, HttpError } from "@/lib/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`pwd-reset-inspect:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      throw new HttpError("Too many requests", 429);
    }

    const { token } = await context.params;
    const result = await inspectPasswordResetToken(token);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
