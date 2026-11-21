import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireAuth } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateBankProfileSchema } from "@/lib/validation/schemas";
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
    const actor = await requireAuth();
    const { id } = await context.params;
    assertBankScope(actor, id);

    const input = updateBankProfileSchema.parse(await readBoundedJson(request));

    const updatedId = await withTenantTransaction(actor, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        city: string;
        website_url: string | null;
        description_ru: string;
        description_uz: string;
      }>(
        "SELECT id, city, website_url, description_ru, description_uz FROM banks WHERE id = $1 LIMIT 1",
        [id]
      );
      const before = currentRes.rows[0];
      if (!before) throw new HttpError("Bank not found", 404);

      const updated = await tx.query<{ id: string }>(
        `UPDATE banks
         SET city = COALESCE($2, city),
             website_url = CASE WHEN $3::text IS NULL THEN website_url WHEN $3 = '' THEN NULL ELSE $3 END,
             description_ru = COALESCE($4, description_ru),
             description_uz = COALESCE($5, description_uz),
             updated_at = NOW()
         WHERE id = $1
         RETURNING id`,
        [
          id,
          input.city ?? null,
          input.websiteUrl !== undefined ? input.websiteUrl : null,
          input.descriptionRu ?? null,
          input.descriptionUz ?? null,
        ]
      );
      if (updated.rows.length === 0) {
        throw new HttpError("Access denied for this bank record", 403);
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "BANK_PROFILE_UPDATED",
          entityType: "bank",
          entityId: id,
          before,
          after: input,
          ipAddress: getClientIp(request),
        },
        tx
      );

      return updated.rows[0]!.id;
    });

    return NextResponse.json({ ok: true, id: updatedId });
  } catch (error) {
    return handleApiError(error);
  }
}
