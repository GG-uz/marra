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

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
