import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { isValidMatchStatusTransition } from "@/lib/domain/tournament-engine";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateMatchStatusSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";
import type { MatchStatus } from "@/types/domain";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: matchId } = await context.params;
    const input = updateMatchStatusSchema.parse(await request.json());

    await withTenantTransaction(actor, async (tx) => {
      const scopeRes = await tx.query<{ id: string; organizer_id: string | null }>(
        `SELECT m.id, t.organizer_id
         FROM matches m
         JOIN tournaments t ON t.id = m.tournament_id
         WHERE m.id = $1 LIMIT 1`,
        [matchId]
      );
      const scope = scopeRes.rows[0];
      if (!scope) throw new HttpError("Match not found", 404);
      assertTournamentManager(actor, scope.organizer_id);

      const matchRes = await tx.query<{
        id: string;
        status: MatchStatus;
        home_team_id: string | null;
        away_team_id: string | null;
        organizer_id: string | null;
        tournament_status: string;
      }>(
        `SELECT m.id, m.status, m.home_team_id, m.away_team_id, t.organizer_id, t.status AS tournament_status
         FROM matches m
         JOIN tournaments t ON t.id = m.tournament_id
         WHERE m.id = $1 FOR UPDATE OF m`,
        [matchId]
      );
      const match = matchRes.rows[0];
      if (!match) throw new HttpError("Match not found", 404);

      if (
        match.tournament_status === "COMPLETED" ||
        match.tournament_status === "CANCELLED"
      ) {
        throw new HttpError("Tournament is already closed", 409);
      }
      if (input.status === "LIVE" && (!match.home_team_id || !match.away_team_id)) {
        throw new HttpError(
          "Both teams must be assigned before starting a match",
          400
        );
      }
      if (!isValidMatchStatusTransition(match.status, input.status)) {
        throw new HttpError(
          `Cannot transition match from ${match.status} to ${input.status}`,
          409
        );
      }

      await tx.query(
        `UPDATE matches
         SET status = $2,
             scheduled_at = COALESCE($3, scheduled_at),
             venue_id = COALESCE($4, venue_id),
             updated_at = NOW()
         WHERE id = $1`,
        [matchId, input.status, input.scheduledAt ?? null, input.venueId ?? null]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "MATCH_STATUS_UPDATED",
          entityType: "match",
          entityId: matchId,
          before: { status: match.status },
          after: input,
          ipAddress: getClientIp(request),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true, status: input.status });
  } catch (error) {
    return handleApiError(error);
  }
}
