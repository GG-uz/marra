import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { completeTournamentTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;

    const result = await completeTournamentTx({
      tournamentId,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
