import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { extractManagedLogoFilename, getLogoStorage } from "@/lib/storage/logo-storage";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; photoId: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: matchId, photoId } = await context.params;

    const imageUrl = await withTenantTransaction(actor, async (tx) => {
      const res = await tx.query<{ image_url: string; organizer_id: string | null }>(
        `SELECT ph.image_url, t.organizer_id
         FROM match_photos ph
         JOIN matches m ON m.id = ph.match_id
         LEFT JOIN tournaments t ON t.id = m.tournament_id
         WHERE ph.id = $1 AND ph.match_id = $2
         LIMIT 1`,
        [photoId, matchId]
      );
      const row = res.rows[0];
      if (!row) throw new HttpError("Photo not found", 404);
      if (actor.role === "ORGANIZER" && row.organizer_id !== actor.id) {
        throw new HttpError("Only this tournament's organizer can remove photos", 403);
      }
      const deleted = await tx.query("DELETE FROM match_photos WHERE id = $1", [photoId]);
      if (deleted.rowCount === 0) throw new HttpError("Photo not found", 404);
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "MATCH_PHOTO_REMOVED",
          entityType: "match",
          entityId: matchId,
          before: { photoId, imageUrl: row.image_url },
          ipAddress: getClientIp(request),
        },
        tx
      );
      return row.image_url;
    });

    const file = extractManagedLogoFilename(imageUrl);
    if (file) await getLogoStorage().delete(file).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
