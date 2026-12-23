import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertStandaloneMatchManager } from "@/lib/db/tournament-ops";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createMatchEventSchema } from "@/lib/validation/schemas";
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
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: matchId } = await context.params;
    const input = createMatchEventSchema.parse(await readBoundedJson(request));

    const eventId = await withTenantTransaction(actor, async (tx) => {
      const matchRes = await tx.query<{
        id: string;
        tournament_id: string | null;
        home_team_id: string | null;
        away_team_id: string | null;
        organizer_id: string | null;
        tournament_status: string | null;
        tournament_archived_at: string | null;
      }>(
        `SELECT m.id, m.tournament_id, m.home_team_id, m.away_team_id,
                t.organizer_id, t.status AS tournament_status, t.archived_at AS tournament_archived_at
         FROM matches m
         LEFT JOIN tournaments t ON t.id = m.tournament_id
         WHERE m.id = $1 LIMIT 1`,
        [matchId]
      );
      const match = matchRes.rows[0];
      if (!match) throw new HttpError("Match not found", 404);
      if (match.tournament_id !== null) {
        assertTournamentManager(actor, match.organizer_id);
      } else {
        await assertStandaloneMatchManager(tx, actor, matchId);
      }

      if (match.tournament_archived_at !== null) {
        throw new HttpError(
          "Cannot add match events to an archived tournament until restored",
          409
        );
      }
      if (
        match.tournament_status === "COMPLETED" ||
        match.tournament_status === "CANCELLED"
      ) {
        throw new HttpError("Cannot add match events to a closed tournament", 409);
      }

      if (
        input.teamId !== match.home_team_id &&
        input.teamId !== match.away_team_id
      ) {
        throw new HttpError("Event team must be one of the participating teams", 400);
      }

      if (input.playerId) {
        const playerCheck = await tx.query<{ id: string }>(
          `SELECT p.id
           FROM players p
           JOIN teams t ON t.organization_id = p.organization_id
           WHERE p.id = $1 AND t.id = $2 AND p.is_active = TRUE
           LIMIT 1`,
          [input.playerId, input.teamId]
        );
        if (playerCheck.rows.length === 0) {
          throw new HttpError(
            "Active player does not belong to the selected team's organization",
            400
          );
        }
      }

      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO match_events (match_id, team_id, player_id, event_type, minute, extra_minute, note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          matchId,
          input.teamId,
          input.playerId ?? null,
          input.eventType,
          input.minute,
          input.extraMinute ?? null,
          input.note || null,
          actor.id,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "MATCH_EVENT_RECORDED",
          entityType: "match_event",
          entityId: inserted.rows[0]!.id,
          after: { matchId, ...input },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return inserted.rows[0]!.id;
    });

    return NextResponse.json({ id: eventId }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
