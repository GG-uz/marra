import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { transitionTournamentLifecycleTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { tournamentLifecycleSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id } = await context.params;
    const input = tournamentLifecycleSchema.parse(await readBoundedJson(request));

    const result = await transitionTournamentLifecycleTx({
      tournamentId: id,
      action: input.action,
      reason: input.reason || undefined,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      { ok: true, tournament: result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
