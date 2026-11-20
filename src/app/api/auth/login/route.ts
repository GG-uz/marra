import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { verifyPassword } from "@/lib/auth/password";
import {
  buildSessionCookieOptions,
  createSession,
} from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { loginSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";
import type { RoleCode } from "@/types/domain";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`login:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many login attempts. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const input = loginSchema.parse(await request.json());

    const emailRl = checkRateLimit(
      `login:email:${input.email.toLowerCase()}`,
      10,
      5 * 60_000
    );
    if (!emailRl.allowed) {
      throw new HttpError(
        `Too many login attempts for this account. Retry in ${emailRl.retryAfterSeconds}s`,
        429
      );
    }

    const res = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      is_active: boolean;
      role_code: RoleCode;
      bank_id: string | null;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.is_active,
              r.code AS role_code, u.bank_id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE LOWER(u.email) = LOWER($1)
       LIMIT 1`,
      [input.email]
    );

    const user = res.rows[0];
    if (!user || !user.is_active || !verifyPassword(input.password, user.password_hash)) {
      throw new HttpError("Invalid email or password", 401);
    }

    const session = await createSession(user.id, {
      ipAddress: ip,
      userAgent: request.headers.get("user-agent"),
    });

    await writeAuditLog({
      actorUserId: user.id,
      actorRole: user.role_code,
      action: "USER_LOGIN",
      entityType: "user",
      entityId: user.id,
      ipAddress: ip,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role_code,
        bankId: user.bank_id,
      },
    });
    const opts = buildSessionCookieOptions(session.expiresAt);
    response.cookies.set(opts.name, session.token, opts);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
