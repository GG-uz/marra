import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { applyTournamentSchema } from "@/lib/validation/schemas";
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
    const rl = await checkRateLimitAsync(`entry-submit:${actor.id}`, 20, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many tournament entry submissions. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const { id: tournamentId } = await context.params;
    const input = applyTournamentSchema.parse(await readBoundedJson(request));

    const uniquePlayerIds = Array.from(new Set(input.playerIds));

    const entry = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        id: string;
        discipline_id: string;
        status: string;
        archived_at: string | null;
        min_roster_size: number;
        max_roster_size: number;
        max_teams: number;
      }>(
        "SELECT id, discipline_id, status, archived_at, min_roster_size, max_roster_size, max_teams FROM tournaments WHERE id = $1 FOR UPDATE",
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      if (trn.archived_at !== null || trn.status !== "REGISTRATION_OPEN") {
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
        organization_id: string;
        discipline_id: string;
      }>(
        "SELECT id, organization_id, discipline_id FROM teams WHERE id = $1 AND is_active = TRUE LIMIT 1",
        [input.teamId]
      );
      const team = teamRes.rows[0];
      if (!team) throw new HttpError("Team not found", 404);

      assertBankScope(actor, team.organization_id);

      if (team.discipline_id !== trn.discipline_id) {
        throw new HttpError("Team discipline does not match tournament discipline", 400);
      }

      // Verify every submitted player belongs to this organization
      const playersRes = await tx.query<{
        id: string;
        jersey_number: number | null;
        position: string;
      }>(
        `SELECT id, jersey_number, position
         FROM players
         WHERE organization_id = $1 AND is_active = TRUE AND id = ANY($2::uuid[])`,
        [team.organization_id, uniquePlayerIds]
      );
      if (playersRes.rows.length !== uniquePlayerIds.length) {
        throw new HttpError(
          "All submitted roster players must belong to your verified organization",
          403
        );
      }

      const existingRes = await tx.query<{ id: string; status: string }>(
        `SELECT id, status FROM tournament_entries
         WHERE tournament_id = $1 AND team_id = $2
         FOR UPDATE`,
        [tournamentId, team.id]
      );
      const existing = existingRes.rows[0];
      let entryRow: { id: string; status: string };

      if (existing) {
        if (existing.status !== "WITHDRAWN") {
          throw new HttpError(
            "This team already has an application for this tournament",
            409
          );
        }

        // Cleanly replace previous withdrawn tournament roster snapshot BEFORE transitioning
        // WITHDRAWN -> PENDING (strictly enforced by RLS bsl_entry_is_unapproved_open)
        await tx.query(
          `DELETE FROM team_rosters
           WHERE team_id = $1 AND tournament_id = $2`,
          [team.id, tournamentId]
        );

        const reactivated = await tx.query<{ id: string; status: string }>(
          `UPDATE tournament_entries
           SET status = 'PENDING',
               submitted_by = $2,
               review_notes = NULL,
               reviewed_by = NULL,
               reviewed_at = NULL,
               updated_at = NOW()
           WHERE id = $1 AND status = 'WITHDRAWN'
           RETURNING id, status`,
          [existing.id, actor.id]
        );
        if (reactivated.rows.length === 0) {
          throw new HttpError(
            "This team already has an application for this tournament",
            409
          );
        }
        entryRow = reactivated.rows[0]!;
      } else {
        const inserted = await tx.query<{ id: string; status: string }>(
          `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
           VALUES ($1, $2, $3, $4, 'PENDING')
           RETURNING id, status`,
          [tournamentId, team.id, team.organization_id, actor.id]
        );
        entryRow = inserted.rows[0]!;
      }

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
          action: existing
            ? "TOURNAMENT_ENTRY_RESUBMITTED"
            : "TOURNAMENT_ENTRY_SUBMITTED",
          entityType: "tournament_entry",
          entityId: entryRow.id,
          after: {
            tournamentId,
            teamId: team.id,
            organizationId: team.organization_id,
            rosterSize: playersRes.rows.length,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return entryRow;
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
