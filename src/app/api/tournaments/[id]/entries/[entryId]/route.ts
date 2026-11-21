import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { removeTeamFromTournamentTx } from "@/lib/db/tournament-ops";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { reviewEntrySchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; entryId: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId, entryId } = await context.params;
    const input = reviewEntrySchema.parse(await readBoundedJson(request));

    const result = await withTenantTransaction(actor, async (tx) => {
      const trnScopeRes = await tx.query<{ organizer_id: string | null }>(
        "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
        [tournamentId]
      );
      const trnScope = trnScopeRes.rows[0];
      if (!trnScope) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, trnScope.organizer_id);

      const entryRes = await tx.query<{
        id: string;
        tournament_id: string;
        team_id: string;
        bank_id: string;
        status: string;
        organizer_id: string | null;
        tournament_status: string;
        tournament_archived_at: string | null;
        max_teams: number;
      }>(
        `SELECT te.*, t.organizer_id, t.status AS tournament_status,
                t.archived_at AS tournament_archived_at, t.max_teams
         FROM tournament_entries te
         JOIN tournaments t ON t.id = te.tournament_id
         WHERE te.id = $1 AND te.tournament_id = $2
         FOR UPDATE OF te`,
        [entryId, tournamentId]
      );
      const entry = entryRes.rows[0];
      if (!entry) throw new HttpError("Tournament entry not found", 404);

      if (
        entry.tournament_status === "COMPLETED" ||
        entry.tournament_status === "CANCELLED"
      ) {
        throw new HttpError(
          "Cannot modify entries of a closed tournament",
          409
        );
      }
      if (entry.tournament_archived_at !== null) {
        throw new HttpError(
          "Cannot modify entries of an archived tournament until restored",
          409
        );
      }

      if (input.decision === "APPROVED") {
        const approvedCountRes = await tx.query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM tournament_entries WHERE tournament_id = $1 AND status = 'APPROVED' AND id <> $2",
          [tournamentId, entryId]
        );
        if (Number(approvedCountRes.rows[0]?.cnt ?? 0) >= entry.max_teams) {
          throw new HttpError("Tournament has reached max approved teams", 409);
        }
      }

      await tx.query(
        `UPDATE tournament_entries
         SET status = $2, review_notes = $3, reviewed_by = $4, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [entryId, input.decision, input.reviewNotes || null, actor.id]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action:
            input.decision === "APPROVED"
              ? "TOURNAMENT_ENTRY_APPROVED"
              : "TOURNAMENT_ENTRY_REJECTED",
          entityType: "tournament_entry",
          entityId: entryId,
          before: { status: entry.status },
          after: { status: input.decision, reviewNotes: input.reviewNotes },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return { id: entryId, status: input.decision };
    });

    return NextResponse.json({ entry: result });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; entryId: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId, entryId } = await context.params;

    const result = await removeTeamFromTournamentTx({
      tournamentId,
      entryId,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
