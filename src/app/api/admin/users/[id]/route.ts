import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { updateUserRoleSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id: targetUserId } = await context.params;
    const input = updateUserRoleSchema.parse(await readBoundedJson(request));

    if (targetUserId === actor.id && input.roleCode !== "SUPER_ADMIN") {
      throw new HttpError("Super administrator cannot demote own account", 400);
    }
    if (targetUserId === actor.id && input.isActive === false) {
      throw new HttpError("Super administrator cannot deactivate own account", 400);
    }

    await withTenantTransaction(actor, async (tx) => {
      const beforeRes = await tx.query<{
        id: string;
        role_code: string;
        organization_id: string | null;
        is_active: boolean;
      }>(
        `SELECT u.id, r.code AS role_code, u.organization_id, u.is_active
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1 FOR UPDATE OF u`,
        [targetUserId]
      );
      const before = beforeRes.rows[0];
      if (!before) throw new HttpError("User not found", 404);

      // Guard the platform against losing its last active SUPER_ADMIN.
      const removesSuperAdmin =
        before.role_code === "SUPER_ADMIN" &&
        (input.roleCode !== "SUPER_ADMIN" || input.isActive === false);
      if (removesSuperAdmin) {
        const remainingSuperAdmins = await tx.query<{ id: string }>(
          `SELECT u.id
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE r.code = 'SUPER_ADMIN'
             AND u.is_active = TRUE
             AND u.id <> $1
           FOR UPDATE OF u`,
          [targetUserId]
        );
        if (remainingSuperAdmins.rows.length === 0) {
          throw new HttpError(
            "Cannot remove or deactivate the last active super administrator",
            400
          );
        }
      }

      const effectiveBankId =
        input.bankId !== undefined ? input.bankId : before.organization_id;

      if (input.roleCode === "ORG_MANAGER") {
        if (!effectiveBankId) {
          throw new HttpError(
            "A verified organization must be assigned to an ORG_MANAGER user",
            400
          );
        }
        const bankCheck = await tx.query<{ id: string; status: string }>(
          "SELECT id, status FROM organizations WHERE id = $1 LIMIT 1",
          [effectiveBankId]
        );
        const bank = bankCheck.rows[0];
        if (!bank) {
          throw new HttpError("Assigned organization not found", 400);
        }
        if (bank.status !== "VERIFIED") {
          throw new HttpError(
            "Assigned organization must be in VERIFIED status",
            409
          );
        }
      }

      const roleRes = await tx.query<{ id: string }>(
        "SELECT id FROM roles WHERE code = $1 LIMIT 1",
        [input.roleCode]
      );
      const roleId = roleRes.rows[0]?.id;
      if (!roleId) throw new HttpError("Role not found", 400);

      const nextBankId =
        input.roleCode === "ORG_MANAGER" ? effectiveBankId : null;

      await tx.query(
        `UPDATE users
         SET role_id = $2,
             organization_id = $3,
             is_active = COALESCE($4, is_active),
             updated_at = NOW()
         WHERE id = $1`,
        [
          targetUserId,
          roleId,
          nextBankId,
          input.isActive ?? null,
        ]
      );

      // Immediately revoke active sessions if deactivated, role changed, OR organization tenant reassigned
      if (
        input.isActive === false ||
        before.role_code !== input.roleCode ||
        before.organization_id !== nextBankId
      ) {
        await tx.query(
          "UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
          [targetUserId]
        );
      }

      if (input.isActive === false) {
        await tx.query(
          "UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL",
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

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(
      `admin-users-delete:${actor.id}:${ip}`,
      20,
      60_000
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many requests. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const { id: targetUserId } = await context.params;
    if (targetUserId === actor.id) {
      throw new HttpError("Super administrator cannot delete own account", 400);
    }

    try {
      await withTenantTransaction(actor, async (tx) => {
        const beforeRes = await tx.query<{
          id: string;
          email: string;
          full_name: string;
          role_code: string;
          organization_id: string | null;
          is_active: boolean;
        }>(
          `SELECT u.id, u.email, u.full_name, r.code AS role_code,
                  u.organization_id, u.is_active
           FROM users u JOIN roles r ON r.id = u.role_id
           WHERE u.id = $1 FOR UPDATE OF u`,
          [targetUserId]
        );
        const before = beforeRes.rows[0];
        if (!before) throw new HttpError("User not found", 404);
        if (before.role_code === "SUPER_ADMIN") {
          throw new HttpError(
            "Super administrator accounts cannot be deleted. Deactivate the account instead.",
            403
          );
        }

        // Sessions and reset tokens cascade; user-authored history blocks deletion (23503).
        await tx.query("DELETE FROM users WHERE id = $1", [targetUserId]);

        await writeAuditLog(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "USER_DELETED",
            entityType: "user",
            entityId: targetUserId,
            before,
            ipAddress: ip,
          },
          tx
        );
      });
    } catch (error) {
      const pgErr = error as { code?: string };
      if (pgErr?.code === "23503") {
        throw new HttpError(
          "User has related records or history and cannot be deleted. Deactivate the account instead.",
          409
        );
      }
      throw error;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
