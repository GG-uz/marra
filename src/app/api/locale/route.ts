import { NextResponse } from "next/server";
import { z } from "zod";
import { LOCALE_COOKIE_NAME } from "@/i18n/config";
import { shouldUseSecureCookie } from "@/lib/auth/session";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

const schema = z.object({ locale: z.enum(["ru", "uz"]) });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = schema.parse(await readBoundedJson(request));
    const res = NextResponse.json({ ok: true, locale: body.locale });
    res.cookies.set(LOCALE_COOKIE_NAME, body.locale, {
      httpOnly: false,
      sameSite: "lax",
      secure: shouldUseSecureCookie(request),
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
