import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { listStandaloneMatches } from "@/lib/db/queries";
import { createStandaloneMatchTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { createStandaloneMatchSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

export async function GET(request: Request) {
  try {
    await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { searchParams } = new URL(request.url);
    const seasonId = searchParams.get("seasonId") ?? undefined;
    const matches = await listStandaloneMatches({ seasonId });
    return NextResponse.json(
      { matches },
      {
        headers: {
          "Cache-Control": "private, no-store",
          Vary: "Cookie",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const input = createStandaloneMatchSchema.parse(
      await readBoundedJson(request)
    );

    const match = await createStandaloneMatchTx({
      disciplineId: input.disciplineId,
      seasonId: input.seasonId,
      homeTeamId: input.homeTeamId,
      awayTeamId: input.awayTeamId,
      matchType: input.matchType,
      isRated: input.isRated,
      stage: input.stage,
      roundName: input.roundName,
      venueId: input.venueId ?? null,
      scheduledAt: input.scheduledAt ?? null,
      notes: input.notes,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ match }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
