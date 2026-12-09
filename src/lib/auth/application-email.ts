import { withTenantTransaction } from "@/lib/db/client";
import { generateSecureToken, hashToken } from "@/lib/auth/password";

/** How long the "confirm your email" link of an organization application lives. */
export const APPLICATION_EMAIL_CONFIRM_TTL_MS = 7 * 24 * 60 * 60_000;

export type ApplicationEmailConfirmResult =
  | "confirmed"
  | "already"
  | "expired"
  | "invalid";

/** A fresh one-time token: the raw value goes into the email, only the hash into the DB. */
export function createApplicationEmailToken(now = Date.now()) {
  const token = generateSecureToken(32);
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(now + APPLICATION_EMAIL_CONFIRM_TTL_MS),
  };
}

export function applicationConfirmUrl(baseUrl: string, token: string): string {
  return `${baseUrl}/confirm-email/${encodeURIComponent(token)}`;
}

/**
 * Marks the application's email as confirmed. Runs as a guest: the SECURITY
 * DEFINER function is the only way past RLS, and it only touches the row whose
 * token hash matches.
 */
export async function confirmApplicationEmail(
  token: string
): Promise<ApplicationEmailConfirmResult> {
  if (!/^[a-f0-9]{64}$/.test(token)) return "invalid";
  return withTenantTransaction(null, async (tx) => {
    const res = await tx.query<{ result: ApplicationEmailConfirmResult }>(
      "SELECT public.bsl_confirm_application_email($1) AS result",
      [hashToken(token)]
    );
    return res.rows[0]?.result ?? "invalid";
  });
}
