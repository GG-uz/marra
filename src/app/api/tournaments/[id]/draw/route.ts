import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { buildKnockoutDraw, MIN_TEAMS_TO_START } from "@/lib/domain/knockout-draw";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

/**
 * Draws a knockout tournament by lot: shuffles the approved teams with a
 * cryptographic random source and creates the whole bracket at once — play-in
 * matches if the field is uneven, every round to the final, and the 3rd-place
 * match — with winners and semifinal losers linked to their next match.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;

    const result = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        organizer_id: string | null;
        status: string;
        archived_at: string | null;
        format: string;
        discipline_id: string;
        season_id: string;
        is_rated: boolean;
      }>(
        `SELECT organizer_id, status, archived_at, format, discipline_id, season_id, is_rated
         FROM tournaments WHERE id = $1 FOR UPDATE`,
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, trn.organizer_id);
      if (trn.archived_at !== null || trn.status === "COMPLETED" || trn.status === "CANCELLED") {
        throw new HttpError("Cannot schedule matches for closed tournament", 409);
      }
      if (trn.format !== "KNOCKOUT") {
        throw new HttpError("The bracket draw is only for knockout tournaments", 400);
      }

      const existing = await tx.query<{ n: string }>(
        "SELECT COUNT(*)::text AS n FROM matches WHERE tournament_id = $1 AND status <> 'CANCELLED'",
        [tournamentId]
      );
      if (Number(existing.rows[0]?.n ?? 0) > 0) {
        throw new HttpError("The bracket has already been drawn", 409);
      }

      const entries = await tx.query<{ team_id: string }>(
        `SELECT team_id FROM tournament_entries
         WHERE tournament_id = $1 AND status = 'APPROVED'
         ORDER BY team_id`,
        [tournamentId]
      );
      const teamIds = entries.rows.map((r) => r.team_id);
      if (teamIds.length < MIN_TEAMS_TO_START) {
        throw new HttpError(
          `At least ${MIN_TEAMS_TO_START} approved teams are required to start the tournament`,
          409
        );
      }

      const draw = buildKnockoutDraw(teamIds);
      const idByKey = new Map<string, string>();
      for (const m of draw.matches) {
        const inserted = await tx.query<{ id: string }>(
          `INSERT INTO matches (
             tournament_id, discipline_id, season_id, stage, match_type, is_rated,
             round_name, match_number, bracket_slot, home_team_id, away_team_id, status
           )
           VALUES ($1, $2, $3, $4, 'CHAMPIONSHIP', $5, $6, $7, $8, $9, $10, 'SCHEDULED')
           RETURNING id`,
          [
            tournamentId,
            trn.discipline_id,
            trn.season_id,
            m.stage,
            trn.is_rated,
            m.side ? `Side ${m.side}` : "Bracket",
            m.matchNumber,
            m.side,
            m.homeTeamId,
            m.awayTeamId,
          ]
        );
        idByKey.set(m.key, inserted.rows[0]!.id);
      }
      for (const m of draw.matches) {
        if (!m.next && !m.loserNext) continue;
        await tx.query(
          `UPDATE matches
           SET next_match_id = $2, next_match_slot = $3,
               loser_next_match_id = $4, loser_next_match_slot = $5
           WHERE id = $1`,
          [
            idByKey.get(m.key),
            m.next ? idByKey.get(m.next.key) : null,
            m.next?.slot ?? null,
            m.loserNext ? idByKey.get(m.loserNext.key) : null,
            m.loserNext?.slot ?? null,
          ]
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_BRACKET_DRAWN",
          entityType: "tournament",
          entityId: tournamentId,
          after: {
            teams: teamIds.length,
            bracketSize: draw.bracketSize,
            playInMatches: draw.playInCount,
            firstRound: draw.matches
              .filter((m) => m.homeTeamId || m.awayTeamId)
              .map((m) => ({ stage: m.stage, n: m.matchNumber, home: m.homeTeamId, away: m.awayTeamId })),
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return {
        matches: draw.matches.length,
        playInMatches: draw.playInCount,
        bracketSize: draw.bracketSize,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
