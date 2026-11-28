import { NextResponse } from "next/server";
import { acceptInvitationTx } from "@/lib/auth/onboarding";
import {
  buildSessionCookieOptions,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { acceptInvitationSchema } from "@/lib/validation/schemas";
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
    const rl = await checkRateLimitAsync(`invite:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      throw new HttpError("Too many requests", 429);
    }

    const input = acceptInvitationSchema.parse(await readBoundedJson(request));

    const cookieHeader = request.headers.get("cookie") ?? "";
    for (const part of cookieHeader.split(";")) {
      const [k, v] = part.split("=");
      if (k?.trim() === SESSION_COOKIE_NAME && v?.trim()) {
        await revokeSessionByToken(v.trim()).catch(() => {});
      }
    }

    const { user, session } = await acceptInvitationTx({
      token: input.token,
      password: input.password,
      phone: input.phone,
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    const response = NextResponse.json(
      { user },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
    const opts = buildSessionCookieOptions(session.expiresAt, request);
    response.cookies.set(opts.name, session.token, opts);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
