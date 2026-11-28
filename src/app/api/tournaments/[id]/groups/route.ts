import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import {
  assignGroupTeamSchema,
  createGroupSchema,
} from "@/lib/validation/schemas";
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
    const input = createGroupSchema.parse(await readBoundedJson(request));

    const group = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        organizer_id: string | null;
        status: string;
        archived_at: string | null;
      }>(
        "SELECT organizer_id, status, archived_at FROM tournaments WHERE id = $1 FOR UPDATE",
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, trn.organizer_id);
      if (trn.archived_at !== null) {
        throw new HttpError(
          "Cannot modify groups of an archived tournament until restored",
          409
        );
      }
      if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
        throw new HttpError("Cannot modify groups of a closed tournament", 409);
      }

      const countRes = await tx.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM tournament_groups WHERE tournament_id = $1",
        [tournamentId]
      );
      const order = Number(countRes.rows[0]?.cnt ?? 0) + 1;

      const inserted = await tx.query<{ id: string; code: string; name: string }>(
        `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
         VALUES ($1, UPPER($2), $3, $4, $5)
         RETURNING id, code, name`,
        [tournamentId, input.code, input.name, input.advancingCount, order]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_GROUP_CREATED",
          entityType: "tournament_group",
          entityId: inserted.rows[0]!.id,
          after: inserted.rows[0],
          ipAddress: getClientIp(request),
        },
        tx
      );

      return inserted.rows[0]!;
    });

    return NextResponse.json({ group }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id: tournamentId } = await context.params;
    const input = assignGroupTeamSchema.parse(await readBoundedJson(request));

    const membershipId = await withTenantTransaction(actor, async (tx) => {
      const trnRes = await tx.query<{
        organizer_id: string | null;
        status: string;
        archived_at: string | null;
      }>(
        "SELECT organizer_id, status, archived_at FROM tournaments WHERE id = $1 FOR UPDATE",
        [tournamentId]
      );
      const trn = trnRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, trn.organizer_id);
      if (trn.archived_at !== null) {
        throw new HttpError(
          "Cannot modify groups of an archived tournament until restored",
          409
        );
      }
      if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
        throw new HttpError("Cannot modify groups of a closed tournament", 409);
      }

      const groupCheck = await tx.query<{ id: string }>(
        "SELECT id FROM tournament_groups WHERE id = $1 AND tournament_id = $2 LIMIT 1",
        [input.groupId, tournamentId]
      );
      if (groupCheck.rows.length === 0) {
        throw new HttpError("Group does not belong to this tournament", 400);
      }

      const approvedRes = await tx.query<{ id: string }>(
        `SELECT id FROM tournament_entries
         WHERE tournament_id = $1 AND team_id = $2 AND status = 'APPROVED'
         LIMIT 1`,
        [tournamentId, input.teamId]
      );
      if (approvedRes.rows.length === 0) {
        throw new HttpError("Only approved teams can be assigned to a group", 400);
      }

      const membership = await tx.query<{ id: string }>(
        `INSERT INTO group_memberships (tournament_id, group_id, team_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (tournament_id, team_id) DO UPDATE
           SET group_id = EXCLUDED.group_id, updated_at = NOW()
         RETURNING id`,
        [tournamentId, input.groupId, input.teamId]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "GROUP_TEAM_ASSIGNED",
          entityType: "group_membership",
          entityId: membership.rows[0]!.id,
          after: { tournamentId, groupId: input.groupId, teamId: input.teamId },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return membership.rows[0]!.id;
    });

    return NextResponse.json({ ok: true, id: membershipId });
  } catch (error) {
    return handleApiError(error);
  }
}
