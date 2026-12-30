/**
 * Which page loads the visit counter (Cloudflare Web Analytics) may see.
 * An allowlist on purpose: password-reset, invite and e-mail links carry a
 * secret in the path, and the counter reports the path and the referrer.
 */
const COUNTED = /^\/(?:$|(?:rankings|tournaments|organizations|banks|matches|for-organizations|register|privacy|terms)(?:\/|$))/;

export function shouldCountVisit(
  pathname: string,
  referrer: string,
  origin: string
): boolean {
  if (!COUNTED.test(pathname)) return false;
  if (!referrer) return true;
  try {
    const from = new URL(referrer);
    return from.origin !== origin || COUNTED.test(from.pathname);
  } catch {
    return false;
  }
}
