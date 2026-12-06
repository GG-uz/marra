import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { getOrganizationProfile } from "@/lib/db/queries";
import { assertBankScope, requireAuth } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { updateBankProfileSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

/**
 * Compatibility GET endpoint mirroring `/api/organizations/[slug]` (accepts either slug or UUID).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const seasonId =
      searchParams.get("seasonId") ?? searchParams.get("season") ?? undefined;

    const profile = await getOrganizationProfile(id, seasonId);
    if (!profile) {
      throw new HttpError("Organization not found", 404);
    }

    return NextResponse.json(profile);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireAuth();
    const { id } = await context.params;
    assertBankScope(actor, id);
    const rl = await checkRateLimitAsync(`bank-update:${actor.id}`, 20, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many profile updates. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }

    const input = updateBankProfileSchema.parse(await readBoundedJson(request));

    const updatedId = await withTenantTransaction(actor, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        type: string;
        city: string;
        website_url: string | null;
        description_ru: string;
        description_uz: string;
        match_photos_consent_at: string | null;
      }>(
        `SELECT id, type, city, website_url, description_ru, description_uz,
                match_photos_consent_at
         FROM organizations WHERE id = $1 LIMIT 1`,
        [id]
      );
      const before = currentRes.rows[0];
      if (!before) throw new HttpError("Organization not found", 404);
      if (input.allowMatchPhotos !== undefined && before.type !== "SCHOOL") {
        throw new HttpError("Photo consent applies only to schools", 400);
      }

      const updated = await tx.query<{ id: string }>(
        `UPDATE organizations
         SET city = COALESCE($2, city),
             website_url = CASE WHEN $3::text IS NULL THEN website_url WHEN $3 = '' THEN NULL ELSE $3 END,
             description_ru = COALESCE($4, description_ru),
             description_uz = COALESCE($5, description_uz),
             match_photos_consent_at = CASE
               WHEN $6::boolean IS NULL THEN match_photos_consent_at
               WHEN $6::boolean THEN COALESCE(match_photos_consent_at, NOW())
               ELSE NULL END,
             match_photos_consent_by = CASE
               WHEN $6::boolean IS NULL THEN match_photos_consent_by
               WHEN $6::boolean THEN COALESCE(match_photos_consent_by, $7::uuid)
               ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING id`,
        [
          id,
          input.city ?? null,
          input.websiteUrl !== undefined ? input.websiteUrl : null,
          input.descriptionRu ?? null,
          input.descriptionUz ?? null,
          input.allowMatchPhotos ?? null,
          actor.id,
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
