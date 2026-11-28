import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  buildClearedSessionCookieOptions,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { assertSameOrigin, handleApiError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      await revokeSessionByToken(token);
    }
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
