import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { readImageMultipart, storeValidatedImage } from "@/lib/storage/image-upload";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

const MAX_PHOTOS_PER_MATCH = 3;

/**
 * Optional team photos for a match (proof the league is real, for sponsors and media).
 * SUPER_ADMIN or the match's tournament organizer (enforced again by RLS).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const rl = await checkRateLimitAsync(`match-photo:${actor.id}`, 30, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(`Too many uploads. Retry in ${rl.retryAfterSeconds}s`, 429);
    }
    const { id: matchId } = await context.params;

    // Validate access and the limit BEFORE storing anything.
    await withTenantTransaction(actor, async (tx) => {
      const matchRes = await tx.query<{
        id: string;
        organizer_id: string | null;
        status: string;
        photos_blocked: boolean;
      }>(
        `SELECT m.id, t.organizer_id, m.status,
                EXISTS (
                  SELECT 1
                  FROM teams tm
                  JOIN organizations o ON o.id = tm.organization_id
                  WHERE tm.id IN (m.home_team_id, m.away_team_id)
                    AND o.type = 'SCHOOL'
                    AND o.match_photos_consent_at IS NULL
                ) AS photos_blocked
         FROM matches m
         LEFT JOIN tournaments t ON t.id = m.tournament_id
         WHERE m.id = $1
         LIMIT 1`,
        [matchId]
      );
      const match = matchRes.rows[0];
      if (!match) throw new HttpError("Match not found", 404);
      // Pupils are on these photos: every school in the match must allow them.
      if (match.photos_blocked) {
        throw new HttpError("A school in this match has not allowed match photos", 403);
      }
      // Photos document a match that actually took place.
      if (match.status !== "LIVE" && match.status !== "FINISHED") {
        throw new HttpError("Photos can be added only to a live or finished match", 409);
      }
      if (actor.role === "ORGANIZER" && match.organizer_id !== actor.id) {
        throw new HttpError("Only this tournament's organizer can add photos", 403);
      }
      const countRes = await tx.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM match_photos WHERE match_id = $1",
        [matchId]
      );
      if (Number(countRes.rows[0]?.cnt ?? 0) >= MAX_PHOTOS_PER_MATCH) {
        throw new HttpError(`A match can have at most ${MAX_PHOTOS_PER_MATCH} photos`, 409);
      }
    });

    const { image } = await readImageMultipart(request, { requireImage: true });
    const stored = await storeValidatedImage(image!);

    try {
      const photo = await withTenantTransaction(actor, async (tx) => {
        await tx.query("SELECT id FROM matches WHERE id = $1 FOR UPDATE", [matchId]);
        const countRes = await tx.query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM match_photos WHERE match_id = $1",
          [matchId]
        );
        if (Number(countRes.rows[0]?.cnt ?? 0) >= MAX_PHOTOS_PER_MATCH) {
          throw new HttpError(`A match can have at most ${MAX_PHOTOS_PER_MATCH} photos`, 409);
        }
        const inserted = await tx.query<{ id: string }>(
          `INSERT INTO match_photos (match_id, image_url, uploaded_by)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [matchId, stored.publicUrl, actor.id]
        );
        const photoId = inserted.rows[0]!.id;
        await writeAuditLog(
          {
            actorUserId: actor.id,
            actorRole: actor.role,
            action: "MATCH_PHOTO_ADDED",
            entityType: "match",
            entityId: matchId,
            after: { photoId, imageUrl: stored.publicUrl },
            ipAddress: getClientIp(request),
          },
          tx
        );
        return { id: photoId, imageUrl: stored.publicUrl };
      });
      return NextResponse.json({ photo }, { status: 201 });
    } catch (dbErr) {
      await stored.storage.delete(stored.fileName).catch(() => {});
      throw dbErr;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
