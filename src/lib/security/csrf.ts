export function verifySameOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    // Non-browser API clients or same-origin server calls without Origin header
    return true;
  }

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return false;

  try {
    const originUrl = new URL(origin);
    if (originUrl.host === host) {
      return true;
    }
    const configuredAppUrl = process.env.APP_URL;
    if (configuredAppUrl) {
      const appUrl = new URL(configuredAppUrl);
      if (originUrl.host === appUrl.host) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
