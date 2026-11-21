import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { updateManualTiebreakTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateTiebreakSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;
    const input = updateTiebreakSchema.parse(await readBoundedJson(request));

    const standings = await updateManualTiebreakTx({
      tournamentId,
      groupId: input.groupId,
      orderedTeamIds: input.orderedTeamIds,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ standings });
  } catch (error) {
    return handleApiError(error);
  }
}
