import { NextResponse } from "next/server";
import { AuthorizationError, requireRole } from "@/lib/auth/session";
import { listMatchChallenges } from "@/lib/db/queries";
import { createMatchChallengeTx } from "@/lib/db/tournament-ops";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { createChallengeSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import { notifyChallengeCreated } from "@/lib/notifications/events";

export async function GET() {
  try {
    const actor = await requireRole(["ORG_MANAGER", "ORGANIZER", "SUPER_ADMIN"]);
    if (actor.role === "ORG_MANAGER" && actor.bankStatus !== "VERIFIED") {
      throw new AuthorizationError(
        "Organization profile must be verified first",
        403
      );
    }
    const data = await listMatchChallenges(actor);
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "private, no-store",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER"]);
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(
      `challenge-create:${actor.id}`,
      20,
      10 * 60_000
    );
    if (!rl.allowed) {
      throw new HttpError(
        `Too many challenge requests. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const input = createChallengeSchema.parse(await readBoundedJson(request));

    const challenge = await createMatchChallengeTx({
      disciplineId: input.disciplineId,
      challengerTeamId: input.challengerTeamId,
      opponentOrgId: input.opponentOrgId,
      isRated: input.isRated,
      proposedAt: input.proposedAt,
      venue: input.venue,
      note: input.note,
      actor,
      ipAddress: ip,
    });

    notifyChallengeCreated({
      challengeId: challenge.id,
      challengerOrgId: challenge.challengerOrgId,
      challengerTeamId: challenge.challengerTeamId,
      opponentOrgId: challenge.opponentOrgId,
      disciplineId: challenge.disciplineId,
      proposedAt: challenge.proposedAt,
      venue: challenge.venue,
      isRated: challenge.isRated,
    });

    return NextResponse.json({ challenge }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
