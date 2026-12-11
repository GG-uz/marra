import { NextResponse } from "next/server";
import { ensureLeagueTableTx } from "@/lib/db/tournament-ops";
import { withTenantTransaction } from "@/lib/db/client";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createMatchSchema } from "@/lib/validation/schemas";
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
    const { id: tournamentId } = await context.params;
    const input = createMatchSchema.parse(await readBoundedJson(request));

    if (input.homeTeamId && input.awayTeamId && input.homeTeamId === input.awayTeamId) {
      throw new HttpError("Home and away teams must be different", 400);
    }

    const match = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        organizer_id: string | null;
        status: string;
        archived_at: string | null;
        discipline_id: string;
        season_id: string;
        is_rated: boolean;
      }>(
        "SELECT organizer_id, status, archived_at, discipline_id, season_id, is_rated FROM tournaments WHERE id = $1 LIMIT 1",
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, trn.organizer_id);

      if (trn.archived_at !== null) {
        throw new HttpError(
          "Cannot schedule matches for an archived tournament until restored",
          409
        );
      }
      if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
        throw new HttpError("Cannot schedule matches for closed tournament", 409);
      }

      // Verify group belongs to this tournament
      if (input.groupId) {
        const grpCheck = await tx.query<{ id: string }>(
          "SELECT id FROM tournament_groups WHERE id = $1 AND tournament_id = $2 LIMIT 1",
          [input.groupId, tournamentId]
        );
        if (grpCheck.rows.length === 0) {
          throw new HttpError("Group does not belong to this tournament", 400);
        }
      }

      // Verify teams are approved participants of this tournament
      const teamIdsToCheck = [input.homeTeamId, input.awayTeamId].filter(
        (id): id is string => Boolean(id)
      );
      if (teamIdsToCheck.length > 0) {
        const entriesCheck = await tx.query<{ team_id: string }>(
          `SELECT team_id FROM tournament_entries
           WHERE tournament_id = $1 AND status = 'APPROVED' AND team_id = ANY($2::uuid[])`,
          [tournamentId, teamIdsToCheck]
        );
        if (entriesCheck.rows.length !== teamIdsToCheck.length) {
          throw new HttpError(
            "Scheduled teams must be approved participants of this tournament",
            400
          );
        }
      }

      // Verify downstream bracket links belong to the SAME tournament
      const downstreamLinks = [input.nextMatchId, input.loserNextMatchId].filter(
        (id): id is string => Boolean(id)
      );
      if (downstreamLinks.length > 0) {
        const linkCheck = await tx.query<{ id: string }>(
          "SELECT id FROM matches WHERE tournament_id = $1 AND id = ANY($2::uuid[])",
          [tournamentId, downstreamLinks]
        );
        const uniqueLinks = new Set(downstreamLinks);
        if (linkCheck.rows.length !== uniqueLinks.size) {
          throw new HttpError(
            "Linked knockout matches must belong to the same tournament",
            400
          );
        }
      }

      // Round-robin: every group-stage match belongs to the single league table.
      const leagueTableId =
        !input.groupId && input.stage === "GROUP"
          ? await ensureLeagueTableTx(tx, tournamentId)
          : null;
      const isQualification =
        input.stage === "QUALIFICATION" || input.matchType === "QUALIFICATION";
      const resolvedMatchType = isQualification
        ? "QUALIFICATION"
        : (input.matchType ?? "CHAMPIONSHIP");
      const resolvedIsRated =
        isQualification || !trn.is_rated
          ? false
          : (input.isRated ?? trn.is_rated);

      const inserted = await tx.query<{ id: string; stage: string; round_name: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, group_id, stage, match_type, is_rated,
           round_name, match_number, bracket_slot,
           home_team_id, away_team_id, home_placeholder, away_placeholder,
           venue_id, scheduled_at, status,
           next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'SCHEDULED', $17, $18, $19, $20)
         RETURNING id, stage, round_name`,
        [
          tournamentId,
          trn.discipline_id,
          trn.season_id,
          input.groupId ?? leagueTableId,
          input.stage,
          resolvedMatchType,
          resolvedIsRated,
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

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "MATCH_SCHEDULED",
          entityType: "match",
          entityId: inserted.rows[0]!.id,
          after: { tournamentId, ...input },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return inserted.rows[0]!;
    });

    return NextResponse.json({ match }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
