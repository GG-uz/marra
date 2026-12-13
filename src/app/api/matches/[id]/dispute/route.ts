import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { resolveScoreDispute } from "@/lib/db/score-reports";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

const scoreField = z.number().int().min(0).max(99);
const resolveSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("SET_SCORE"), homeScore: scoreField, awayScore: scoreField }),
  z.object({ action: z.literal("REMOVE") }),
]);

/** MARRA settles a disputed friendly: final score or remove the match. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id: matchId } = await context.params;
    const input = resolveSchema.parse(await readBoundedJson(request));
    const result = await resolveScoreDispute({
      matchId,
      ...input,
      actor,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
