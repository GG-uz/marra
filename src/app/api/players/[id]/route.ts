import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { updatePlayerTx } from "@/lib/db/tournament-ops";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updatePlayerSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const { id: playerId } = await context.params;
    const input = updatePlayerSchema.parse(await readBoundedJson(request));

    const updated = await updatePlayerTx({
      playerId,
      fullName: input.fullName,
      position: input.position,
      jerseyNumber: input.jerseyNumber,
      birthYear: input.birthYear,
      hemisStudentId: input.hemisStudentId,
      hemisCertificateUrl: input.hemisCertificateUrl,
      schoolClass: input.schoolClass,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ player: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Safely soft-archives a player (`players.is_active = FALSE`, active squad row marked `LEFT`).
 * Historical tournament rosters (`tournament_id IS NOT NULL`) and `match_events` are NEVER deleted.
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const { id: playerId } = await context.params;

    await withTenantTransaction(actor, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        organization_id: string;
        full_name: string;
        is_active: boolean;
      }>(
        `SELECT id, organization_id, full_name, is_active
         FROM players
         WHERE id = $1
         FOR UPDATE`,
        [playerId]
      );

      const player = currentRes.rows[0];
      if (!player) {
        throw new HttpError("Player not found", 404);
      }

      assertBankScope(actor, player.organization_id);

      if (!player.is_active) {
        throw new HttpError("Player is already archived", 409);
      }

      await tx.query(
        "UPDATE players SET is_active = FALSE, updated_at = NOW() WHERE id = $1",
        [playerId]
      );

      await tx.query(
        `UPDATE team_rosters
         SET status = 'LEFT', left_at = NOW()
         WHERE player_id = $1 AND tournament_id IS NULL AND status = 'ACTIVE'`,
        [playerId]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "PLAYER_ARCHIVED",
          entityType: "player",
          entityId: playerId,
          before: { isActive: true, fullName: player.full_name },
          after: { isActive: false },
          ipAddress: getClientIp(request),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true, archived: true });
  } catch (error) {
    return handleApiError(error);
  }
}
