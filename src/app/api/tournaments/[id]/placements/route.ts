import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { completeAcademicCompetitionTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { academicPlacementsSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;
    const input = academicPlacementsSchema.parse(
      await readBoundedJson(request)
    );

    const result = await completeAcademicCompetitionTx({
      tournamentId,
      placements: input.placements,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
