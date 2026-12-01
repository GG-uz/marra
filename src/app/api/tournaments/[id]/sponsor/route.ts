import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { isSafeHttpsUrl } from "@/lib/validation/schemas";
import { extractManagedLogoFilename, getLogoStorage } from "@/lib/storage/logo-storage";
import { readImageMultipart, storeValidatedImage } from "@/lib/storage/image-upload";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

/**
 * Tournament sponsor ("Cup supported by X"). SUPER_ADMIN only: a sponsor is shown
 * publicly and must be a real, contracted partner — never placeholder branding.
 */
const sponsorFieldsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || isSafeHttpsUrl(v), {
      message: "Sponsor website must use https://",
    })
    .optional()
    .default(""),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const rl = await checkRateLimitAsync(`sponsor-set:${actor.id}`, 20, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(`Too many requests. Retry in ${rl.retryAfterSeconds}s`, 429);
    }
    const { id } = await context.params;

    const { fields, image } = await readImageMultipart(request, { requireImage: false });
    const input = sponsorFieldsSchema.parse({
      name: fields.get("name") ?? "",
      url: fields.get("url") ?? "",
    });

    const stored = image ? await storeValidatedImage(image) : null;

    let previousLogoUrl: string | null = null;
    try {
      previousLogoUrl = await withTenantTransaction(actor, async (tx) => {
        const current = await tx.query<{ sponsor_logo_url: string | null }>(
          "SELECT sponsor_logo_url FROM tournaments WHERE id = $1 FOR UPDATE",
          [id]
        );
        if (current.rows.length === 0) throw new HttpError("Tournament not found", 404);
        const before = current.rows[0]!.sponsor_logo_url;
        const nextLogo = stored ? stored.publicUrl : before;

        await tx.query(
          `UPDATE tournaments
           SET sponsor_name = $2, sponsor_url = $3, sponsor_logo_url = $4, updated_at = NOW()
           WHERE id = $1`,
          [id, input.name, input.url || null, nextLogo]
        );
        await writeAuditLog(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "TOURNAMENT_SPONSOR_SET",
            entityType: "tournament",
            entityId: id,
            after: { sponsorName: input.name, sponsorUrl: input.url || null, logo: Boolean(nextLogo) },
            ipAddress: getClientIp(request),
          },
          tx
        );
        return stored ? before : null;
      });
    } catch (dbErr) {
      if (stored) await stored.storage.delete(stored.fileName).catch(() => {});
      throw dbErr;
    }

    const previousFile = extractManagedLogoFilename(previousLogoUrl);
    if (previousFile && previousFile !== stored?.fileName) {
      await getLogoStorage().delete(previousFile).catch(() => {});
    }

    return NextResponse.json({ ok: true }, { status: 200 });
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
    const { id } = await context.params;

    const previousLogoUrl = await withTenantTransaction(actor, async (tx) => {
      const current = await tx.query<{ sponsor_logo_url: string | null }>(
        "SELECT sponsor_logo_url FROM tournaments WHERE id = $1 FOR UPDATE",
        [id]
      );
      if (current.rows.length === 0) throw new HttpError("Tournament not found", 404);
      await tx.query(
        `UPDATE tournaments
         SET sponsor_name = NULL, sponsor_url = NULL, sponsor_logo_url = NULL, updated_at = NOW()
         WHERE id = $1`,
        [id]
      );
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_SPONSOR_REMOVED",
          entityType: "tournament",
          entityId: id,
          ipAddress: getClientIp(request),
        },
        tx
      );
      return current.rows[0]!.sponsor_logo_url;
    });

    const previousFile = extractManagedLogoFilename(previousLogoUrl);
    if (previousFile) await getLogoStorage().delete(previousFile).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
