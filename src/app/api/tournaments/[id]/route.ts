import { NextResponse } from "next/server";
import { z } from "zod";
import { withTenantTransaction } from "@/lib/db/client";
import { getTournamentDetail } from "@/lib/db/queries";
import { assertTournamentManager, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

const updateSchema = z.object({
  status: z
    .enum([
      "UPCOMING",
      "REGISTRATION_OPEN",
      "REGISTRATION_CLOSED",
      "ACTIVE",
      "CANCELLED",
    ])
    .optional(),
  rulesRu: z.string().max(3000).optional(),
  rulesUz: z.string().max(3000).optional(),
  descriptionRu: z.string().max(2000).optional(),
  descriptionUz: z.string().max(2000).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const detail = await getTournamentDetail(id);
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
    const input = updateSchema.parse(await request.json());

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
        organizer_id: string | null;
        status: string;
      }>("SELECT id, organizer_id, status FROM tournaments WHERE id = $1 FOR UPDATE", [
        id,
      ]);
      const trn = currentRes.rows[0];
      if (!trn) throw new HttpError("Tournament not found", 404);

      if (trn.status === "COMPLETED") {
        throw new HttpError("Completed tournaments cannot be altered", 409);
      }

      await tx.query(
        `UPDATE tournaments
         SET status = COALESCE($2, status),
             rules_ru = COALESCE($3, rules_ru),
             rules_uz = COALESCE($4, rules_uz),
             description_ru = COALESCE($5, description_ru),
             description_uz = COALESCE($6, description_uz),
             updated_at = NOW()
         WHERE id = $1`,
        [
          id,
          input.status ?? null,
          input.rulesRu ?? null,
          input.rulesUz ?? null,
          input.descriptionRu ?? null,
          input.descriptionUz ?? null,
        ]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_UPDATED",
          entityType: "tournament",
          entityId: id,
          before: { status: trn.status },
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
