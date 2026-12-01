import { withAuthSystemTransaction } from "@/lib/db/client";
import {
  generateSecureToken,
  hashPasswordAsync,
  hashToken,
} from "@/lib/auth/password";
import { createSession, revokeAllUserSessions } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { sendPasswordResetEmail } from "@/lib/mail/mailer";
import { HttpError } from "@/lib/http";
import type { BankStatus, RoleCode } from "@/types/domain";

export type InvitationInspectResult =
  | { status: "invalid" | "used" | "expired" }
  | {
      status: "valid";
      email: string;
      fullName: string;
      roleCode: RoleCode;
      bankName: string | null;
      expiresAt: string;
    };

export async function inspectInvitationToken(
  rawToken: string
): Promise<InvitationInspectResult> {
  if (!rawToken || rawToken.length < 32 || rawToken.length > 128) {
    return { status: "invalid" };
  }
  const tokenHash = hashToken(rawToken);

  return withAuthSystemTransaction(async (tx) => {
    const res = await tx.query<{
      email: string;
      full_name: string;
      role_code: RoleCode;
      bank_name: string | null;
      bank_status: BankStatus | null;
      expires_at: string;
      accepted_at: string | null;
    }>(
      `SELECT i.email, i.full_name, r.code AS role_code, b.name AS bank_name,
              b.status AS bank_status, i.expires_at, i.accepted_at
       FROM invitations i
       JOIN roles r ON r.id = i.role_id
       LEFT JOIN organizations b ON b.id = i.organization_id
       WHERE i.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );
    const inv = res.rows[0];
    if (!inv) return { status: "invalid" };
    if (inv.accepted_at) return { status: "used" };
    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      return { status: "expired" };
    }
    if (inv.role_code === "ORG_MANAGER" && inv.bank_status !== "VERIFIED") {
      return { status: "invalid" };
    }

    return {
      status: "valid",
      email: inv.email,
      fullName: inv.full_name,
      roleCode: inv.role_code,
      bankName: inv.bank_name,
      expiresAt: new Date(inv.expires_at).toISOString(),
    };
  });
}

export async function acceptInvitationTx(params: {
  token: string;
  password: string;
  phone?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  const tokenHash = hashToken(params.token);
  const passwordHash = await hashPasswordAsync(params.password);

  return withAuthSystemTransaction(async (tx) => {
    const invRes = await tx.query<{
      id: string;
      email: string;
      full_name: string;
      role_id: string;
      role_code: RoleCode;
      organization_id: string | null;
      bank_status: BankStatus | null;
      expires_at: string;
      accepted_at: string | null;
    }>(
      `SELECT i.id, i.email, i.full_name, i.role_id, r.code AS role_code,
              i.organization_id, b.status AS bank_status, i.expires_at, i.accepted_at
       FROM invitations i
       JOIN roles r ON r.id = i.role_id
       LEFT JOIN organizations b ON b.id = i.organization_id
       WHERE i.token_hash = $1
       FOR UPDATE OF i`,
      [tokenHash]
    );
    const inv = invRes.rows[0];
    if (!inv) throw new HttpError("Invitation token is invalid", 404);
    if (inv.accepted_at) throw new HttpError("Invitation already used", 409);
    if (new Date(inv.expires_at).getTime() <= Date.now()) {
      throw new HttpError("Invitation token has expired", 410);
    }
    if (inv.role_code === "ORG_MANAGER" && inv.bank_status !== "VERIFIED") {
      throw new HttpError("Organization profile must be verified before accepting invitation", 403);
    }

    const dup = await tx.query<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [inv.email]
    );
    if (dup.rows.length > 0) {
      throw new HttpError("An account with this email already exists", 409);
    }
    const userRes = await tx.query<{
      id: string;
      email: string;
      full_name: string;
    }>(
      `INSERT INTO users (email, password_hash, full_name, phone, role_id, organization_id, is_active, email_verified_at)
       VALUES (LOWER($1), $2, $3, $4, $5, $6, TRUE, NOW())
       RETURNING id, email, full_name`,
      [
        inv.email,
        passwordHash,
        inv.full_name,
        params.phone || null,
        inv.role_id,
        inv.organization_id,
      ]
    );
    const user = userRes.rows[0]!;

    await tx.query(
      "UPDATE invitations SET accepted_at = NOW() WHERE id = $1",
      [inv.id]
    );

    const session = await createSession(
      user.id,
      {
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
      },
      tx
    );

    await writeAuditLog(
      {
        actorUserId: user.id,
        actorRole: inv.role_code,
        action: "INVITATION_ACCEPTED",
        entityType: "invitation",
        entityId: inv.id,
        after: { userId: user.id, roleCode: inv.role_code },
        ipAddress: params.ipAddress ?? null,
      },
      tx
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: inv.role_code,
        organizationId: inv.organization_id,
        bankId: inv.organization_id,
      },
      session,
    };
  });
}

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 60 minutes

/**
 * Generates a single-use password reset token (storing only its SHA-256 hash)
 * and sends a reset link via the configured mail transport.
 * Designed for anti-enumeration: callers must always return an identical 200 response.
 */
export async function requestPasswordResetTx(params: {
  email: string;
  baseUrl: string;
  ipAddress?: string | null;
}): Promise<{ dispatched: boolean }> {
  const normalizedEmail = params.email.trim().toLowerCase();

  const prepared = await withAuthSystemTransaction(async (tx) => {
    const userRes = await tx.query<{
      id: string;
      email: string;
      full_name: string;
      is_active: boolean;
      role_code: RoleCode;
    }>(
      `SELECT u.id, u.email, u.full_name, u.is_active, r.code AS role_code
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE LOWER(u.email) = LOWER($1)
       LIMIT 1`,
      [normalizedEmail]
    );

    const user = userRes.rows[0];
    if (!user || !user.is_active) {
      return null;
    }

    // Invalidate any previously issued unused reset tokens for this user
    await tx.query(
      "UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL",
      [user.id]
    );

    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    const tokenRes = await tx.query<{ id: string }>(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [user.id, tokenHash, expiresAt.toISOString(), params.ipAddress ?? null]
    );

    await writeAuditLog(
      {
        actorUserId: user.id,
        actorRole: user.role_code,
        action: "PASSWORD_RESET_REQUESTED",
        entityType: "password_reset_token",
        entityId: tokenRes.rows[0]!.id,
        after: { expiresAt: expiresAt.toISOString() },
        ipAddress: params.ipAddress ?? null,
      },
      tx
    );

    return {
      tokenId: tokenRes.rows[0]!.id,
      email: user.email,
      fullName: user.full_name,
      rawToken,
      expiresAt,
    };
  });

  if (!prepared) {
    return { dispatched: false };
  }

  const resetUrl = `${params.baseUrl.replace(/\/+$/, "")}/reset-password/${prepared.rawToken}`;
  try {
    await sendPasswordResetEmail({
      to: prepared.email,
      fullName: prepared.fullName,
      resetUrl,
      expiresAt: prepared.expiresAt,
    });
    return { dispatched: true };
  } catch (err) {
    // Roll back undelivered reset token and swallow SMTP failure cleanly so
    // /api/auth/forgot-password never leaks account existence via 500 vs 200.
    const errCode = (err as { code?: string })?.code ?? "SMTP_ERROR";
    console.error("[MARRA Password Reset Mail Error]", { code: errCode });
    await withAuthSystemTransaction((tx) =>
      tx.query(
        "UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1 AND used_at IS NULL",
        [prepared.tokenId]
      )
    ).catch(() => {});
    return { dispatched: false };
  }
}

export type PasswordResetInspectResult =
  | { status: "invalid" | "used" | "expired" }
  | { status: "valid"; expiresAt: string };

export async function inspectPasswordResetToken(
  rawToken: string
): Promise<PasswordResetInspectResult> {
  if (!rawToken || rawToken.length < 32 || rawToken.length > 128) {
    return { status: "invalid" };
  }
  const tokenHash = hashToken(rawToken);

  return withAuthSystemTransaction(async (tx) => {
    const res = await tx.query<{
      expires_at: string;
      used_at: string | null;
      is_active: boolean;
    }>(
      `SELECT prt.expires_at, prt.used_at, u.is_active
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row || !row.is_active) return { status: "invalid" };
    if (row.used_at) return { status: "used" };
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return { status: "expired" };
    }
    return {
      status: "valid",
      expiresAt: new Date(row.expires_at).toISOString(),
    };
  });
}

/**
 * Atomically consumes a password reset token, updates the user's scrypt password hash,
 * and revokes EVERY active session for that user across all devices.
 */
export async function confirmPasswordResetTx(params: {
  token: string;
  password: string;
  ipAddress?: string | null;
}) {
  const tokenHash = hashToken(params.token);
  const nextHash = await hashPasswordAsync(params.password);

  return withAuthSystemTransaction(async (tx) => {
    const res = await tx.query<{
      id: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
      is_active: boolean;
      role_code: RoleCode;
    }>(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.is_active, r.code AS role_code
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       JOIN roles r ON r.id = u.role_id
       WHERE prt.token_hash = $1
       FOR UPDATE OF prt`,
      [tokenHash]
    );

    const row = res.rows[0];
    if (!row) throw new HttpError("Password reset link is invalid", 404);
    if (!row.is_active) {
      throw new HttpError("User account is inactive", 403);
    }
    if (row.used_at) {
      throw new HttpError("Password reset link has already been used", 409);
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new HttpError("Password reset link has expired", 410);
    }

    await tx.query(
      "UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1",
      [row.user_id, nextHash]
    );

    // Mark this token and any other outstanding tokens for this user as used
    await tx.query(
      "UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL",
      [row.user_id]
    );

    // Immediately invalidate all active sessions across all devices
    const revokedSessionsCount = await revokeAllUserSessions(row.user_id, tx);

    await writeAuditLog(
      {
        actorUserId: row.user_id,
        actorRole: row.role_code,
        action: "PASSWORD_RESET_COMPLETED",
        entityType: "user",
        entityId: row.user_id,
        after: { revokedSessionsCount },
        ipAddress: params.ipAddress ?? null,
      },
      tx
    );

    return { userId: row.user_id, revokedSessionsCount };
  });
}
