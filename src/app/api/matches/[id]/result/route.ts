import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { confirmMatchResultTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { confirmMatchResultSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  readBoundedJson,
} from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: matchId } = await context.params;
    const input = confirmMatchResultSchema.parse(await readBoundedJson(request));

    const result = await confirmMatchResultTx({
      matchId,
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      homePenalties: input.homePenalties ?? null,
      awayPenalties: input.awayPenalties ?? null,
      notes: input.notes,
      refereeName: input.refereeName,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
