import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

/**
 * Allows a verified bank manager (or super admin) to safely withdraw a PENDING tournament application.
 * Approved or rejected entries and entries in completed/cancelled tournaments cannot be withdrawn.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; entryId: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const { id: tournamentId, entryId } = await context.params;

    const result = await withTenantTransaction(actor, async (tx) => {
      const entryRes = await tx.query<{
        id: string;
        tournament_id: string;
        team_id: string;
        organization_id: string;
        status: string;
        tournament_status: string;
        tournament_archived_at: string | null;
      }>(
        `SELECT te.id, te.tournament_id, te.team_id, te.organization_id, te.status,
                t.status AS tournament_status, t.archived_at AS tournament_archived_at
         FROM tournament_entries te
         JOIN tournaments t ON t.id = te.tournament_id
         WHERE te.id = $1 AND te.tournament_id = $2
         LIMIT 1`,
        [entryId, tournamentId]
      );

      const entry = entryRes.rows[0];
      if (!entry) {
        throw new HttpError("Tournament application not found", 404);
      }

      assertBankScope(actor, entry.organization_id);

      if (entry.tournament_archived_at !== null) {
        throw new HttpError(
          "Cannot withdraw an application from an archived tournament",
          409
        );
      }
      if (
        entry.tournament_status === "COMPLETED" ||
        entry.tournament_status === "CANCELLED"
      ) {
        throw new HttpError(
          "Cannot withdraw an application from a closed tournament",
          409
        );
      }

      if (entry.status !== "PENDING") {
        throw new HttpError(
          `Only PENDING applications can be withdrawn (current status: ${entry.status})`,
          409
        );
      }

      // Lock and transition atomically so concurrent double-submits cannot both succeed
      const updated = await tx.query<{ id: string; status: string }>(
        `UPDATE tournament_entries
         SET status = 'WITHDRAWN', updated_at = NOW()
         WHERE id = $1 AND tournament_id = $2 AND status = 'PENDING'
         RETURNING id, status`,
        [entryId, tournamentId]
      );
      if (updated.rows.length === 0) {
        throw new HttpError(
          "Application is no longer in PENDING state",
          409
        );
      }

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_ENTRY_WITHDRAWN",
          entityType: "tournament_entry",
          entityId: entryId,
          before: { status: "PENDING" },
          after: {
            status: "WITHDRAWN",
            tournamentId,
            teamId: entry.team_id,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return updated.rows[0]!;
    });

    return NextResponse.json({ entry: result });
  } catch (error) {
    return handleApiError(error);
  }
}
