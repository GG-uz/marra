import { NextResponse } from "next/server";
import { MIN_TEAMS_TO_START } from "@/lib/domain/tournament-rules";
import { withTenantTransaction } from "@/lib/db/client";
import { getTournamentDetail } from "@/lib/db/queries";
import { deleteDraftTournamentTx } from "@/lib/db/tournament-ops";
import {
  assertTournamentManager,
  getCurrentUser,
  requireRole,
} from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { updateTournamentSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const [{ id }, actor] = await Promise.all([
      context.params,
      getCurrentUser(),
    ]);
    const detail = await getTournamentDetail(id, actor);
    if (!detail) throw new HttpError("Tournament not found", 404);
    return NextResponse.json(detail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id } = await context.params;
    const input = updateTournamentSchema.parse(await readBoundedJson(request));

    await withTenantTransaction(actor, async (tx) => {
      const scopeRes = await tx.query<{ id: string; organizer_id: string | null }>(
        "SELECT id, organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
        [id]
      );
      const scope = scopeRes.rows[0];
      if (!scope) throw new HttpError("Tournament not found", 404);
      assertTournamentManager(actor, scope.organizer_id);

      const currentRes = await tx.query<{
        id: string;
        name: string;
        organizer_id: string | null;
        status: string;
        archived_at: string | null;
        max_teams: number;
        min_roster_size: number;
        max_roster_size: number;
        starts_at: string | null;
        ends_at: string | null;
      }>(
        `SELECT id, name, organizer_id, status, archived_at, max_teams, min_roster_size, max_roster_size, starts_at, ends_at
         FROM tournaments WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const trn = currentRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);

      if (trn.status === "COMPLETED") {
        throw new HttpError("Completed tournaments cannot be altered", 409);
      }
      if (trn.status === "CANCELLED") {
        throw new HttpError("Cancelled tournaments cannot be altered", 409);
      }
      if (trn.archived_at !== null) {
        throw new HttpError(
          "Archived tournaments cannot be edited until restored",
          409
        );
      }
      if (
        trn.status === "ACTIVE" &&
        input.status &&
        (input.status === "UPCOMING" || input.status === "REGISTRATION_OPEN")
      ) {
        throw new HttpError(
          "An active tournament cannot be reverted back to upcoming or open registration",
          409
        );
      }

      // A tournament starts only with a full enough field (owner's rule, Dec 2026).
      if (input.status === "ACTIVE" && trn.status !== "ACTIVE") {
        const approvedRes = await tx.query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM tournament_entries WHERE tournament_id = $1 AND status = 'APPROVED'",
          [id]
        );
        if (Number(approvedRes.rows[0]?.cnt ?? 0) < MIN_TEAMS_TO_START) {
          throw new HttpError(
            `At least ${MIN_TEAMS_TO_START} approved teams are required to start the tournament`,
            409
          );
        }
      }

      const nextMinRoster = input.minRosterSize ?? trn.min_roster_size;
      const nextMaxRoster = input.maxRosterSize ?? trn.max_roster_size;
      if (nextMinRoster > nextMaxRoster) {
        throw new HttpError(
          "Minimum roster size cannot exceed maximum roster size",
          400
        );
      }

      const nextStartsAt =
        input.startsAt !== undefined ? input.startsAt : trn.starts_at;
      const nextEndsAt =
        input.endsAt !== undefined ? input.endsAt : trn.ends_at;
      if (
        nextStartsAt &&
        nextEndsAt &&
        new Date(nextStartsAt).getTime() > new Date(nextEndsAt).getTime()
      ) {
        throw new HttpError(
          "Tournament end date cannot be earlier than start date",
          400
        );
      }

      if (input.maxTeams !== undefined) {
        const approvedRes = await tx.query<{ cnt: string }>(
          "SELECT COUNT(*)::text AS cnt FROM tournament_entries WHERE tournament_id = $1 AND status = 'APPROVED'",
          [id]
        );
        const approvedCount = Number(approvedRes.rows[0]?.cnt ?? 0);
        if (input.maxTeams < approvedCount) {
          throw new HttpError(
            `Max teams cannot be less than currently approved teams (${approvedCount})`,
            409
          );
        }
      }

      const startsAtProvided = input.startsAt !== undefined;
      const endsAtProvided = input.endsAt !== undefined;

      await tx.query(
        `UPDATE tournaments
         SET name = COALESCE($2, name),
             status = COALESCE($3, status),
             rules_ru = COALESCE($4, rules_ru),
             rules_uz = COALESCE($5, rules_uz),
             description_ru = COALESCE($6, description_ru),
             description_uz = COALESCE($7, description_uz),
             max_teams = COALESCE($8, max_teams),
             min_roster_size = COALESCE($9, min_roster_size),
             max_roster_size = COALESCE($10, max_roster_size),
             starts_at = CASE WHEN $11::boolean THEN $12::timestamptz ELSE starts_at END,
             ends_at = CASE WHEN $13::boolean THEN $14::timestamptz ELSE ends_at END,
             updated_at = NOW()
         WHERE id = $1`,
        [
          id,
          input.name ?? null,
          input.status ?? null,
          input.rulesRu ?? null,
          input.rulesUz ?? null,
          input.descriptionRu ?? null,
          input.descriptionUz ?? null,
          input.maxTeams ?? null,
          input.minRosterSize ?? null,
          input.maxRosterSize ?? null,
          startsAtProvided,
          input.startsAt ?? null,
          endsAtProvided,
          input.endsAt ?? null,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_UPDATED",
          entityType: "tournament",
          entityId: id,
          before: {
            name: trn.name,
            status: trn.status,
            maxTeams: trn.max_teams,
            minRosterSize: trn.min_roster_size,
            maxRosterSize: trn.max_roster_size,
          },
          after: input,
          ipAddress: getClientIp(request),
        },
        tx
      );
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const { id } = await context.params;

    const result = await deleteDraftTournamentTx({
      tournamentId: id,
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
