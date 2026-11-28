const LOOPBACK_HOSTNAMES = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

function getEffectiveRequestProtocol(request: Request): string | null {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")
    .at(-1)
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https" || forwardedProto === "http") {
    return `${forwardedProto}:`;
  }
  try {
    const protocol = new URL(request.url).protocol;
    if (protocol === "https:" || protocol === "http:") {
      return protocol;
    }
  } catch {
    // ignore malformed URL
  }
  return null;
}

function originMatchesRequest(candidateUrl: string, request: Request): boolean {
  const configuredAppUrl = process.env.APP_URL?.trim();
  const directHost = request.headers.get("host")?.trim();
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")
    .at(-1)
    ?.trim();

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }

    if (configuredAppUrl) {
      const appUrl = new URL(configuredAppUrl);
      if (parsed.origin === appUrl.origin) {
        return true;
      }
      // Permit local loopback direct Host match (e.g. local health/integration checks)
      if (
        directHost &&
        parsed.host === directHost &&
        LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())
      ) {
        return true;
      }
      return false;
    }

    const host = forwardedHost || directHost;
    if (!host || parsed.host !== host) {
      return false;
    }

    // Prevent cross-scheme http:// -> https:// origin downgrade on HTTPS endpoints
    const reqProtocol = getEffectiveRequestProtocol(request);
    if (
      reqProtocol === "https:" &&
      parsed.protocol !== "https:" &&
      !LOOPBACK_HOSTNAMES.has(parsed.hostname.toLowerCase())
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  // Reject browsers marking request as cross-site or cross-subdomain same-site
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site" || fetchSite === "same-site") {
    return false;
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === "null") return false;
    return originMatchesRequest(origin, request);
  }

  // Fallback check when Origin is omitted (e.g. older browsers) but Referer is present
  const referer = request.headers.get("referer");
  if (referer) {
    return originMatchesRequest(referer, request);
  }

  // Browser-confirmed same-origin fetch without Origin/Referer
  if (fetchSite === "same-origin") {
    return true;
  }

  // Fail closed when session cookie is attached or in production (prevents no-referrer form CSRF)
  const hasSessionCookie =
    request.headers.get("cookie")?.includes("bsl_session=") ?? false;
  if (
    hasSessionCookie ||
    (process.env.NODE_ENV === "production" &&
      process.env.BSL_DEMO_MODE !== "true")
  ) {
    return false;
  }

  // Permit headerless non-cookie programmatic requests in local test/dev harnesses
  return true;
}
