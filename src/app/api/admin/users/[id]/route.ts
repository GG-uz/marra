import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateUserRoleSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id: targetUserId } = await context.params;
    const input = updateUserRoleSchema.parse(await request.json());

    if (targetUserId === actor.id && input.roleCode !== "SUPER_ADMIN") {
      throw new HttpError("Super administrator cannot demote own account", 400);
    }

    await withTenantTransaction(actor, async (tx) => {
      const beforeRes = await tx.query<{
        id: string;
        role_code: string;
        bank_id: string | null;
        is_active: boolean;
      }>(
        `SELECT u.id, r.code AS role_code, u.bank_id, u.is_active
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1 FOR UPDATE OF u`,
        [targetUserId]
      );
      const before = beforeRes.rows[0];
      if (!before) throw new HttpError("User not found", 404);

      const roleRes = await tx.query<{ id: string }>(
        "SELECT id FROM roles WHERE code = $1 LIMIT 1",
        [input.roleCode]
      );
      const roleId = roleRes.rows[0]?.id;
      if (!roleId) throw new HttpError("Role not found", 400);

      await tx.query(
        `UPDATE users
         SET role_id = $2,
             bank_id = CASE WHEN $3::uuid IS NOT NULL THEN $3::uuid WHEN $4 = 'BANK_MANAGER' THEN bank_id ELSE NULL END,
             is_active = COALESCE($5, is_active),
             updated_at = NOW()
         WHERE id = $1`,
        [
          targetUserId,
          roleId,
          input.bankId ?? null,
          input.roleCode,
          input.isActive ?? null,
        ]
      );

      // Immediately revoke active sessions if deactivated or role changed
      if (input.isActive === false || before.role_code !== input.roleCode) {
        await tx.query(
          "UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
          [targetUserId]
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "USER_ROLE_UPDATED",
          entityType: "user",
          entityId: targetUserId,
          before,
          after: input,
          ipAddress: getClientIp(request),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
