import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

/**
 * Error reports leave the country (Sentry stores them abroad), so nothing in
 * them may identify a person or open an account: no e-mails, phone numbers,
 * cookies, request bodies, IP addresses or the one-time tokens in invite and
 * password-reset links. Only the error, its stack and a scrubbed URL go out.
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Uzbek numbers: +998 90 123 45 67, 998901234567, (90) 123-45-67. The
// look-arounds keep UUIDs and other ids intact.
const PHONE =
  /(?<![\w-])\+?(?:998[\s-]?)?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?![\w-])/g;
// The path segment after these is a secret token.
const TOKEN_PATH = /\/(reset-password|invite)\/[^/?#]+/gi;

export function scrubText(text: string): string {
  return text
    .replace(TOKEN_PATH, "/$1/[token]")
    .replace(EMAIL, "[email]")
    .replace(PHONE, "[phone]");
}

/** Drops the query string (it can carry tokens) and hides tokens in the path. */
export function scrubUrl(url: string): string {
  const cut = url.search(/[?#]/);
  return scrubText(cut === -1 ? url : url.slice(0, cut));
}

export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  // Console output can hold anything a developer printed.
  if (crumb.category === "console") return null;
  const data = crumb.data ? { ...crumb.data } : undefined;
  if (data) {
    for (const key of ["url", "from", "to"]) {
      if (typeof data[key] === "string") data[key] = scrubUrl(data[key]);
    }
  }
  return {
    ...crumb,
    message: crumb.message ? scrubText(crumb.message) : crumb.message,
    data,
  };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.server_name;

  if (event.request) {
    const userAgent = event.request.headers?.["user-agent"];
    event.request = {
      method: event.request.method,
      url: event.request.url ? scrubUrl(event.request.url) : undefined,
      headers: userAgent ? { "user-agent": userAgent } : undefined,
    };
  }

  if (event.message) event.message = scrubText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.transaction) event.transaction = scrubUrl(event.transaction);
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((crumb): crumb is Breadcrumb => crumb !== null);
  }
  // Extra context from integrations (e.g. request bodies) is not needed.
  delete event.extra;

  return event;
}
