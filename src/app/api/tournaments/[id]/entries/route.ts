import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { applyTournamentSchema } from "@/lib/validation/schemas";
import { submitTournamentEntryTx } from "@/lib/db/tournament-ops";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const rl = await checkRateLimitAsync(`entry-submit:${actor.id}`, 20, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many tournament entry submissions. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const { id: tournamentId } = await context.params;
    const input = applyTournamentSchema.parse(await readBoundedJson(request));

    const entry = await submitTournamentEntryTx({
      tournamentId,
      teamId: input.teamId,
      playerIds: input.playerIds,
      playersConsent: input.playersConsent,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
