import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { respondToMatchChallengeTx } from "@/lib/db/tournament-ops";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { respondChallengeSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import { notifyChallengeAccepted } from "@/lib/notifications/events";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(
      `challenge-respond:${actor.id}`,
      30,
      10 * 60_000
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many challenge responses. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const { id: challengeId } = await context.params;
    const input = respondChallengeSchema.parse(await readBoundedJson(request));

    const result = await respondToMatchChallengeTx({
      challengeId,
      action: input.action,
      opponentTeamId:
        input.action === "ACCEPT" ? input.opponentTeamId : undefined,
      actor,
      ipAddress: ip,
    });

    if (result.status === "ACCEPTED") {
      notifyChallengeAccepted({
        challengeId: result.challengeId,
        challengerOrgId: result.challengerOrgId,
        opponentOrgId: result.opponentOrgId,
        challengerTeamId: result.challengerTeamId,
        opponentTeamId: result.opponentTeamId,
        disciplineId: result.disciplineId,
        proposedAt: result.proposedAt,
        venue: result.venue,
        isRated: result.isRated,
        matchId: result.resultingMatchId,
      });
    }

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
