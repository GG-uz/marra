import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { closeSeasonAndStartNextTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { resetSeasonSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, readBoundedJson } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id: closingSeasonId } = await context.params;
    const input = resetSeasonSchema.parse(await readBoundedJson(request));

    const result = await closeSeasonAndStartNextTx({
      closingSeasonId,
      nextSeason: {
        name: input.name,
        slug: input.slug,
        year: input.year,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
      },
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
