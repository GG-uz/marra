import { cookies } from "next/headers";
import { cache } from "react";
import { withAuthSystemTransaction, type DbClient } from "@/lib/db/client";
import { generateSecureToken, hashToken } from "@/lib/auth/password";
import type { BankStatus, RoleCode, SessionUser } from "@/types/domain";

export const SESSION_COOKIE_NAME = "bsl_session";
const SESSION_TTL_DAYS = 14;

export async function createSession(
  userId: string,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
  tx?: DbClient
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSecureToken(32);
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  const run = async (client: DbClient) => {
    await client.query(
      `INSERT INTO user_sessions (user_id, token_hash, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        userId,
        tokenHash,
        meta?.ipAddress ?? null,
        meta?.userAgent ?? null,
        expiresAt.toISOString(),
      ]
    );

    await client.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [
      userId,
    ]);
  };

  if (tx) {
    await run(tx);
  } else {
    await withAuthSystemTransaction(run);
  }

  return { token, expiresAt };
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await withAuthSystemTransaction(async (tx) => {
    await tx.query(
      "UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash]
    );
  });
}

export async function revokeAllUserSessions(
  userId: string,
  tx?: DbClient
): Promise<number> {
  const run = async (client: DbClient) => {
    const res = await client.query(
      "UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId]
    );
    return res.rowCount;
  };
  if (tx) return run(tx);
  return withAuthSystemTransaction(run);
}

export async function getSessionUserByToken(
  rawToken: string | undefined | null
): Promise<SessionUser | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashToken(rawToken);

  const res = await withAuthSystemTransaction((tx) =>
    tx.query<{
      id: string;
      email: string;
      full_name: string;
      role_code: RoleCode;
      bank_id: string | null;
      bank_name: string | null;
      bank_slug: string | null;
      bank_status: BankStatus | null;
    }>(
      `SELECT
         u.id,
         u.email,
         u.full_name,
         r.code AS role_code,
         u.bank_id,
         b.name AS bank_name,
         b.slug AS bank_slug,
         b.status AS bank_status
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN banks b ON b.id = u.bank_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
         AND u.is_active = TRUE
       LIMIT 1`,
      [tokenHash]
    )
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role_code,
    bankId: row.bank_id,
    bankName: row.bank_name,
    bankSlug: row.bank_slug,
    bankStatus: row.bank_status,
  };
}

/**
 * Per-request deduplicated session reader (Vercel React Best Practices: server-cache-react).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionUserByToken(rawToken);
});

/**
 * Determines whether cookies should carry the `Secure` attribute.
 * Never sets `Secure` over plain HTTP (including `next start` local demo on http://127.0.0.1),
 * because strict browsers silently drop `Secure` cookies on HTTP and break login.
 * Always sets `Secure` when served over HTTPS directly or behind a TLS proxy (`X-Forwarded-Proto: https`).
 */
export function shouldUseSecureCookie(request?: Request): boolean {
  if (request) {
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto) {
      return forwardedProto === "https";
    }
    try {
      const protocol = new URL(request.url).protocol;
      if (protocol === "https:") return true;
      if (protocol === "http:") return false;
    } catch {
      // Fallback to environment inspection below
    }
  }
  if (process.env.BSL_DEMO_MODE === "true") {
    return false;
  }
  const appUrl = process.env.APP_URL?.trim().toLowerCase();
  if (appUrl) {
    return appUrl.startsWith("https://");
  }
  return process.env.NODE_ENV === "production";
}

export function buildSessionCookieOptions(expiresAt: Date, request?: Request) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookie(request),
    path: "/",
    expires: expiresAt,
  };
}

export function buildClearedSessionCookieOptions(request?: Request) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: shouldUseSecureCookie(request),
    path: "/",
    maxAge: 0,
  };
}

export class AuthorizationError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function requireAuth(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthorizationError("Authentication required", 401);
  }
  return user;
}

export async function requireRole(
  allowed: readonly RoleCode[]
): Promise<SessionUser> {
  const user = await requireAuth();
  if (!allowed.includes(user.role)) {
    throw new AuthorizationError("Insufficient permissions", 403);
  }
  return user;
}

export function assertBankScope(user: SessionUser, targetBankId: string): void {
  if (user.role === "SUPER_ADMIN") return;
  if (user.role !== "BANK_MANAGER" || !user.bankId || user.bankId !== targetBankId) {
    throw new AuthorizationError("Access denied for this bank record", 403);
  }
  if (user.bankStatus !== "VERIFIED") {
    throw new AuthorizationError("Bank profile must be verified first", 403);
  }
}

export function assertTournamentManager(
  user: SessionUser,
  tournamentOrganizerId: string | null
): void {
  if (user.role === "SUPER_ADMIN") return;
  if (user.role === "ORGANIZER" && tournamentOrganizerId === user.id) return;
  throw new AuthorizationError(
    "Only the assigned organizer or super administrator can manage this tournament",
    403
  );
}
