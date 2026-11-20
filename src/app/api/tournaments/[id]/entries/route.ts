import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { applyTournamentSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["BANK_MANAGER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;
    const input = applyTournamentSchema.parse(await request.json());

    const uniquePlayerIds = Array.from(new Set(input.playerIds));

    const entry = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        id: string;
        sport_id: string;
        status: string;
        min_roster_size: number;
        max_roster_size: number;
        max_teams: number;
      }>(
        "SELECT id, sport_id, status, min_roster_size, max_roster_size, max_teams FROM tournaments WHERE id = $1 FOR SHARE",
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      if (trn.status !== "REGISTRATION_OPEN") {
        throw new HttpError("Registration is not open for this tournament", 409);
      }

      if (
        uniquePlayerIds.length < trn.min_roster_size ||
        uniquePlayerIds.length > trn.max_roster_size
      ) {
        throw new HttpError(
          `Tournament roster must include between ${trn.min_roster_size} and ${trn.max_roster_size} players`,
          400
        );
      }

      const teamRes = await tx.query<{
        id: string;
        bank_id: string;
        sport_id: string;
      }>(
        "SELECT id, bank_id, sport_id FROM teams WHERE id = $1 AND is_active = TRUE LIMIT 1",
        [input.teamId]
      );
      const team = teamRes.rows[0];
      if (!team) throw new HttpError("Team not found", 404);

      assertBankScope(actor, team.bank_id);

      if (team.sport_id !== trn.sport_id) {
        throw new HttpError("Team sport does not match tournament sport", 400);
      }

      // Verify every submitted player belongs to this bank
      const playersRes = await tx.query<{
        id: string;
        jersey_number: number | null;
        position: string;
      }>(
        `SELECT id, jersey_number, position
         FROM players
         WHERE bank_id = $1 AND is_active = TRUE AND id = ANY($2::uuid[])`,
        [team.bank_id, uniquePlayerIds]
      );
      if (playersRes.rows.length !== uniquePlayerIds.length) {
        throw new HttpError(
          "All submitted roster players must belong to your verified bank",
          403
        );
      }

      const inserted = await tx.query<{ id: string; status: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING')
         RETURNING id, status`,
        [tournamentId, team.id, team.bank_id, actor.id]
      );

      // Freeze historical tournament roster snapshot separately from active team roster
      for (const p of playersRes.rows) {
        await tx.query(
          `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
           VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
           ON CONFLICT DO NOTHING`,
          [team.id, p.id, tournamentId, p.jersey_number, p.position]
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_ENTRY_SUBMITTED",
          entityType: "tournament_entry",
          entityId: inserted.rows[0]!.id,
          after: {
            tournamentId,
            teamId: team.id,
            bankId: team.bank_id,
            rosterSize: playersRes.rows.length,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return inserted.rows[0]!;
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
