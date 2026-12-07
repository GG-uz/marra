import { NextResponse } from "next/server";
import { withAuthSystemTransaction } from "@/lib/db/client";
import {
  dummyVerifyPasswordAsync,
  verifyPasswordAsync,
} from "@/lib/auth/password";
import {
  buildSessionCookieOptions,
  createSession,
  revokeSessionByToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { assertTurnstile } from "@/lib/security/turnstile";
import { loginSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import type { BankStatus, RoleCode } from "@/types/domain";

function extractCookieToken(request: Request, cookieName: string): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx < 0) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === cookieName) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return null;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`login:${ip}`, 30, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many login attempts. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const body = await readBoundedJson(request);
    await assertTurnstile(body, ip, "login");
    const input = loginSchema.parse(body);
    const normalizedEmail = input.email.toLowerCase();

    // Scope account rate limit to (email + IP) so a remote attacker from one IP cannot
    // lock out the legitimate account owner logging in from another network.
    const emailIpRl = await checkRateLimitAsync(
      `login:email:${normalizedEmail}:${ip}`,
      10,
      5 * 60_000
    );
    if (!emailIpRl.allowed) {
      throw new HttpError(
        `Too many login attempts for this account. Retry in ${emailIpRl.retryAfterSeconds}s`,
        429
      );
    }

    // 1. Short read-only lookup transaction (never hold a DB client open during scrypt!)
    const found = await withAuthSystemTransaction(async (tx) => {
      const res = await tx.query<{
        id: string;
        email: string;
        password_hash: string;
        full_name: string;
        is_active: boolean;
        role_code: RoleCode;
        organization_id: string | null;
        bank_status: BankStatus | null;
      }>(
        `SELECT u.id, u.email, u.password_hash, u.full_name, u.is_active,
                r.code AS role_code, u.organization_id, b.status AS bank_status
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN organizations b ON b.id = u.organization_id
         WHERE LOWER(u.email) = LOWER($1)
         LIMIT 1`,
        [normalizedEmail]
      );
      return res.rows[0] ?? null;
    });

    // 2. Non-blocking scrypt KDF on libuv worker pool OUTSIDE any database transaction
    if (!found) {
      await dummyVerifyPasswordAsync(input.password);
      throw new HttpError("Invalid email or password", 401);
    }

    const passwordValid = await verifyPasswordAsync(
      input.password,
      found.password_hash
    );
    if (!passwordValid) {
      const globalFailRl = await checkRateLimitAsync(
        `login:email-fail:${normalizedEmail}`,
        40,
        10 * 60_000
      );
      if (!globalFailRl.allowed) {
        throw new HttpError(
          `Too many failed login attempts. Retry in ${globalFailRl.retryAfterSeconds}s`,
          429
        );
      }
      throw new HttpError("Invalid email or password", 401);
    }

    if (!found.is_active) {
      throw new HttpError("Account is currently unavailable", 403);
    }
    if (
      found.role_code === "ORG_MANAGER" &&
      found.bank_status !== "VERIFIED"
    ) {
      throw new HttpError("Account is currently unavailable", 403);
    }

    // Revoke any pre-existing session token presented by the caller (session rotation hygiene)
    const priorToken = extractCookieToken(request, SESSION_COOKIE_NAME);
    if (priorToken) {
      await revokeSessionByToken(priorToken).catch(() => {});
    }

    // 3. Short session-creation + audit transaction
    const session = await withAuthSystemTransaction(async (tx) => {
      const createdSession = await createSession(
        found.id,
        {
          ipAddress: ip,
          userAgent: request.headers.get("user-agent"),
        },
        tx
      );

      await writeAuditLog(
        {
          actorUserId: found.id,
          actorRole: found.role_code,
          action: "USER_LOGIN",
          entityType: "user",
          entityId: found.id,
          ipAddress: ip,
        },
        tx
      );

      return createdSession;
    });

    const response = NextResponse.json(
      {
        user: {
          id: found.id,
          email: found.email,
          fullName: found.full_name,
          role: found.role_code,
          organizationId: found.organization_id,
          bankId: found.organization_id,
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
    const opts = buildSessionCookieOptions(session.expiresAt, request);
    response.cookies.set(opts.name, session.token, opts);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
