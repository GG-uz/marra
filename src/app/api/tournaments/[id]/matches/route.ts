import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createMatchSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;
    const input = createMatchSchema.parse(await request.json());

    const trnRes = await query<{ organizer_id: string | null; status: string }>(
      "SELECT organizer_id, status FROM tournaments WHERE id = $1 LIMIT 1",
      [tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) throw new HttpError("Tournament not found", 404);
    assertTournamentManager(actor, trn.organizer_id);

    if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
      throw new HttpError("Cannot schedule matches for closed tournament", 409);
    }

    if (input.homeTeamId && input.awayTeamId && input.homeTeamId === input.awayTeamId) {
      throw new HttpError("Home and away teams must be different", 400);
    }

    const inserted = await query<{ id: string; stage: string; round_name: string }>(
      `INSERT INTO matches (
         tournament_id, group_id, stage, round_name, match_number, bracket_slot,
         home_team_id, away_team_id, home_placeholder, away_placeholder,
         venue_id, scheduled_at, status,
         next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'SCHEDULED', $13, $14, $15, $16)
       RETURNING id, stage, round_name`,
      [
        tournamentId,
        input.groupId ?? null,
        input.stage,
        input.roundName,
        input.matchNumber,
        input.bracketSlot ?? null,
        input.homeTeamId ?? null,
        input.awayTeamId ?? null,
        input.homePlaceholder ?? null,
        input.awayPlaceholder ?? null,
        input.venueId ?? null,
        input.scheduledAt ?? null,
        input.nextMatchId ?? null,
        input.nextMatchSlot ?? null,
        input.loserNextMatchId ?? null,
        input.loserNextMatchSlot ?? null,
      ]
    );

    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "MATCH_SCHEDULED",
      entityType: "match",
      entityId: inserted.rows[0]!.id,
      after: { tournamentId, ...input },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ match: inserted.rows[0] }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
