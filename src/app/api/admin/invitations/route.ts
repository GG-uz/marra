import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { generateSecureToken, hashToken } from "@/lib/auth/password";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createInvitationSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const input = createInvitationSchema.parse(await request.json());

    const roleRes = await query<{ id: string }>(
      "SELECT id FROM roles WHERE code = $1 LIMIT 1",
      [input.roleCode]
    );
    const roleId = roleRes.rows[0]?.id;
    if (!roleId) throw new HttpError("Role not found", 400);

    if (input.roleCode === "BANK_MANAGER" && !input.bankId) {
      throw new HttpError("BANK_MANAGER invitation requires bankId", 400);
    }

    const rawToken = generateSecureToken(24);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const inserted = await query<{ id: string }>(
      `INSERT INTO invitations (email, full_name, role_id, bank_id, token_hash, invited_by, expires_at)
       VALUES (LOWER($1), $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        input.email,
        input.fullName,
        roleId,
        input.bankId ?? null,
        tokenHash,
        actor.id,
        expiresAt.toISOString(),
      ]
    );

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "INVITATION_CREATED",
      entityType: "invitation",
      entityId: inserted.rows[0]!.id,
      after: { email: input.email.toLowerCase(), roleCode: input.roleCode },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      {
        id: inserted.rows[0]!.id,
        token: rawToken,
        expiresAt: expiresAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
