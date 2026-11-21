import { NextResponse } from "next/server";
import { withAuthSystemTransaction } from "@/lib/db/client";
import { dummyVerifyPassword, verifyPassword } from "@/lib/auth/password";
import {
  buildSessionCookieOptions,
  createSession,
} from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { writeAuditLog } from "@/lib/security/audit";
import { loginSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import type { BankStatus, RoleCode } from "@/types/domain";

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

    const input = loginSchema.parse(await readBoundedJson(request));

    const emailRl = await checkRateLimitAsync(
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

    const { user, session } = await withAuthSystemTransaction(async (tx) => {
      const res = await tx.query<{
        id: string;
        email: string;
        password_hash: string;
        full_name: string;
        is_active: boolean;
        role_code: RoleCode;
        bank_id: string | null;
        bank_status: BankStatus | null;
      }>(
        `SELECT u.id, u.email, u.password_hash, u.full_name, u.is_active,
                r.code AS role_code, u.bank_id, b.status AS bank_status
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN banks b ON b.id = u.bank_id
         WHERE LOWER(u.email) = LOWER($1)
         LIMIT 1`,
        [input.email]
      );

      const found = res.rows[0];
      if (!found) {
        // Constant-time equalization to resist timing-based account enumeration
        dummyVerifyPassword(input.password);
        throw new HttpError("Invalid email or password", 401);
      }
      if (!verifyPassword(input.password, found.password_hash)) {
        throw new HttpError("Invalid email or password", 401);
      }
      if (!found.is_active) {
        throw new HttpError("Account is currently unavailable", 403);
      }
      if (
        found.role_code === "BANK_MANAGER" &&
        found.bank_status !== "VERIFIED"
      ) {
        throw new HttpError("Account is currently unavailable", 403);
      }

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

      return { user: found, session: createdSession };
    });

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          role: user.role_code,
          bankId: user.bank_id,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store",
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
