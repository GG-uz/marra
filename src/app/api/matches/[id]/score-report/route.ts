import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { assertCanReportScore, submitScoreReport } from "@/lib/db/score-reports";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { readImageMultipart, storeValidatedImage } from "@/lib/storage/image-upload";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

const scoreField = z.coerce.number().int().min(0).max(99);
const reportSchema = z.object({ homeScore: scoreField, awayScore: scoreField });

/**
 * A team of a friendly match sends its score and a photo (PLAN.md 6.46).
 * multipart/form-data: homeScore, awayScore, file (photo).
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER"]);
    const rl = await checkRateLimitAsync(`score-report:${actor.id}`, 20, 10 * 60_000);
    if (!rl.allowed) {
      throw new HttpError(`Too many uploads. Retry in ${rl.retryAfterSeconds}s`, 429);
    }
    const { id: matchId } = await context.params;

    // Check access before storing the photo.
    await assertCanReportScore(matchId, actor);
    const { fields, image } = await readImageMultipart(request, { requireImage: false });
    const input = reportSchema.parse({
      homeScore: fields.get("homeScore"),
      awayScore: fields.get("awayScore"),
    });

    const stored = image ? await storeValidatedImage(image) : null;
    try {
      const result = await submitScoreReport({
        matchId,
        homeScore: input.homeScore,
        awayScore: input.awayScore,
        photoUrl: stored?.publicUrl ?? null,
        actor,
        ipAddress: getClientIp(request),
      });
      return NextResponse.json(result);
    } catch (err) {
      if (stored) await stored.storage.delete(stored.fileName).catch(() => {});
      throw err;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
