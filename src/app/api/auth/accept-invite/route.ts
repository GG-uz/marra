import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { hashPassword, hashToken } from "@/lib/auth/password";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { acceptInvitationSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const ip = getClientIp(request);
    const rl = checkRateLimit(`invite:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      throw new HttpError("Too many requests", 429);
    }

    const input = acceptInvitationSchema.parse(await request.json());
    const tokenHash = hashToken(input.token);

    const createdUser = await withTransaction(async (tx) => {
      const invRes = await tx.query<{
        id: string;
        email: string;
        full_name: string;
        role_id: string;
        bank_id: string | null;
        expires_at: string;
        accepted_at: string | null;
      }>(
        "SELECT * FROM invitations WHERE token_hash = $1 FOR UPDATE",
        [tokenHash]
      );
      const inv = invRes.rows[0];
      if (!inv) throw new HttpError("Invitation token is invalid", 404);
      if (inv.accepted_at) throw new HttpError("Invitation already used", 409);
      if (new Date(inv.expires_at).getTime() < Date.now()) {
        throw new HttpError("Invitation token has expired", 410);
      }

      const passwordHash = hashPassword(input.password);
      const userRes = await tx.query<{ id: string; email: string }>(
        `INSERT INTO users (email, password_hash, full_name, phone, role_id, bank_id, is_active, email_verified_at)
         VALUES (LOWER($1), $2, $3, $4, $5, $6, TRUE, NOW())
         RETURNING id, email`,
        [inv.email, passwordHash, inv.full_name, input.phone || null, inv.role_id, inv.bank_id]
      );

      await tx.query(
        "UPDATE invitations SET accepted_at = NOW() WHERE id = $1",
        [inv.id]
      );

      await writeAuditLog(
        {
          actorUserId: userRes.rows[0]!.id,
          actorRole: "INVITED_USER",
          action: "INVITATION_ACCEPTED",
          entityType: "invitation",
          entityId: inv.id,
          after: { userId: userRes.rows[0]!.id },
          ipAddress: ip,
        },
        tx
      );

      return userRes.rows[0]!;
    });

    return NextResponse.json({ user: createdUser }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
