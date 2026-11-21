import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { removeParticipantFromTournamentTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError } from "@/lib/http";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; entryId: string; playerId: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId, entryId, playerId } = await context.params;

    const result = await removeParticipantFromTournamentTx({
      tournamentId,
      entryId,
      playerId,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
