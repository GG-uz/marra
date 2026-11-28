import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

const schema = z.object({
  status: z.enum(["VERIFIED", "SUSPENDED", "REJECTED"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id } = await context.params;
    const input = schema.parse(await readBoundedJson(request));

    await withTenantTransaction(actor, async (tx) => {
      const beforeRes = await tx.query<{ id: string; status: string }>(
        "SELECT id, status FROM organizations WHERE id = $1 FOR UPDATE",
        [id]
      );
      const before = beforeRes.rows[0];
      if (!before) throw new HttpError("Organization not found", 404);

      await tx.query(
        `UPDATE organizations
         SET status = $2,
             verified_at = CASE WHEN $2 = 'VERIFIED' THEN COALESCE(verified_at, NOW()) ELSE verified_at END,
             verified_by = CASE WHEN $2 = 'VERIFIED' THEN COALESCE(verified_by, $3) ELSE verified_by END,
             updated_at = NOW()
         WHERE id = $1`,
        [id, input.status, actor.id]
      );

      if (input.status !== "VERIFIED") {
        await tx.query(
          `UPDATE user_sessions
           SET revoked_at = NOW()
           WHERE revoked_at IS NULL
             AND user_id IN (SELECT id FROM users WHERE organization_id = $1)`,
          [id]
        );
        // Expire any pending unaccepted invitations targeting this suspended/rejected organization
        await tx.query(
          `UPDATE invitations
           SET expires_at = NOW()
           WHERE organization_id = $1
             AND accepted_at IS NULL
             AND expires_at > NOW()`,
          [id]
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "BANK_STATUS_UPDATED",
          entityType: "bank",
          entityId: id,
          before: { status: before.status },
          after: { status: input.status },
          ipAddress: getClientIp(request),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true, status: input.status });
  } catch (error) {
    return handleApiError(error);
  }
}
