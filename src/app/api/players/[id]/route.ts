import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updatePlayerSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["BANK_MANAGER", "SUPER_ADMIN"]);
    const { id: playerId } = await context.params;
    const input = updatePlayerSchema.parse(await request.json());

    if (
      input.fullName === undefined &&
      input.position === undefined &&
      input.jerseyNumber === undefined &&
      input.birthYear === undefined
    ) {
      throw new HttpError("At least one field must be provided for update", 400);
    }

    const updated = await withTenantTransaction(actor, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        bank_id: string;
        primary_team_id: string | null;
        full_name: string;
        position: string;
        jersey_number: number | null;
        birth_year: number | null;
        is_active: boolean;
      }>(
        `SELECT id, bank_id, primary_team_id, full_name, position, jersey_number, birth_year, is_active
         FROM players
         WHERE id = $1
         FOR UPDATE`,
        [playerId]
      );

      const before = currentRes.rows[0];
      if (!before || !before.is_active) {
        throw new HttpError("Player not found", 404);
      }

      assertBankScope(actor, before.bank_id);

      const nextFullName = input.fullName ?? before.full_name;
      const nextPosition = input.position ?? before.position;
      const nextJerseyNumber =
        input.jerseyNumber !== undefined
          ? input.jerseyNumber
          : before.jersey_number;
      const nextBirthYear =
        input.birthYear !== undefined ? input.birthYear : before.birth_year;

      const res = await tx.query<{
        id: string;
        full_name: string;
        position: string;
        jersey_number: number | null;
        birth_year: number | null;
      }>(
        `UPDATE players
         SET full_name = $2,
             position = $3,
             jersey_number = $4,
             birth_year = $5,
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, full_name, position, jersey_number, birth_year`,
        [playerId, nextFullName, nextPosition, nextJerseyNumber, nextBirthYear]
      );

      // Update ONLY active squad membership (tournament_id IS NULL).
      // Historical tournament snapshots (tournament_id IS NOT NULL) remain immutable.
      await tx.query(
        `UPDATE team_rosters
         SET position = $2, jersey_number = $3
         WHERE player_id = $1 AND tournament_id IS NULL AND status = 'ACTIVE'`,
        [playerId, nextPosition, nextJerseyNumber]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "PLAYER_UPDATED",
          entityType: "player",
          entityId: playerId,
          before: {
            fullName: before.full_name,
            position: before.position,
            jerseyNumber: before.jersey_number,
            birthYear: before.birth_year,
          },
          after: {
            fullName: nextFullName,
            position: nextPosition,
            jerseyNumber: nextJerseyNumber,
            birthYear: nextBirthYear,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );

      return res.rows[0]!;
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
    const actor = await requireRole(["BANK_MANAGER", "SUPER_ADMIN"]);
    const { id: playerId } = await context.params;

    await withTenantTransaction(actor, async (tx) => {
      const currentRes = await tx.query<{
        id: string;
        bank_id: string;
        full_name: string;
        is_active: boolean;
      }>(
        `SELECT id, bank_id, full_name, is_active
         FROM players
         WHERE id = $1
         FOR UPDATE`,
        [playerId]
      );

      const player = currentRes.rows[0];
      if (!player) {
        throw new HttpError("Player not found", 404);
      }

      assertBankScope(actor, player.bank_id);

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
