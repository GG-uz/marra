import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE_NAME } from "@/i18n/config";
import { LOCALE_HEADER, LOCALE_PARAM } from "@/lib/seo";

/**
 * `?lang=uz` / `?lang=ru` gives every page a crawlable URL per language
 * (search engines carry no cookies). The chosen language is passed to the
 * server render through a request header and remembered in the usual locale
 * cookie, so the visitor keeps browsing in it.
 */
export function proxy(request: NextRequest) {
  const lang = request.nextUrl.searchParams.get(LOCALE_PARAM);
  if (lang !== "ru" && lang !== "uz") return NextResponse.next();

  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, lang);
  const response = NextResponse.next({ request: { headers } });
  if (request.cookies.get(LOCALE_COOKIE_NAME)?.value !== lang) {
    response.cookies.set(LOCALE_COOKIE_NAME, lang, {
      httpOnly: false,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/|brand/|favicon.ico|icon.png|apple-icon.png|robots.txt|sitemap.xml|llms.txt).*)",
  ],
};
