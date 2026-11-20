function hostMatchesRequest(candidateUrl: string, request: Request): boolean {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return false;

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.host === host) {
      return true;
    }
    const configuredAppUrl = process.env.APP_URL;
    if (configuredAppUrl) {
      const appUrl = new URL(configuredAppUrl);
      if (parsed.host === appUrl.host) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  // Reject browsers explicitly marking request as cross-site
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") {
    return false;
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin === "null") return false;
    return hostMatchesRequest(origin, request);
  }

  // Fallback check when Origin is omitted but Referer is present
  const referer = request.headers.get("referer");
  if (referer) {
    return hostMatchesRequest(referer, request);
  }

  // Non-browser API clients without Origin/Referer/Sec-Fetch-Site
  return true;
}
