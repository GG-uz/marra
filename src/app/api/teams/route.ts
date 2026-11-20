import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createTeamSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const bankId = searchParams.get("bankId");
    const params: unknown[] = [];
    const whereClause = bankId
      ? (params.push(bankId),
        "WHERE t.bank_id = $1 AND t.is_active = TRUE AND b.status = 'VERIFIED'")
      : "WHERE t.is_active = TRUE AND b.status = 'VERIFIED'";

    const res = await withTenantTransaction(null, (tx) =>
      tx.query(
        `SELECT t.id, t.bank_id, b.name AS bank_name, b.slug AS bank_slug,
                t.sport_id, sp.slug AS sport_slug, t.name, t.short_code,
                t.captain_name, t.coach_name, t.primary_color
         FROM teams t
         JOIN banks b ON b.id = t.bank_id
         JOIN sports sp ON sp.id = t.sport_id
         ${whereClause}
         ORDER BY t.created_at DESC`,
        params
      )
    );
    return NextResponse.json({ teams: res.rows });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["BANK_MANAGER", "SUPER_ADMIN"]);
    const rawBody = await request.json();
    const input = createTeamSchema.parse(rawBody);

    const targetBankId =
      actor.role === "SUPER_ADMIN" && typeof rawBody.bankId === "string"
        ? rawBody.bankId
        : actor.bankId;
    if (!targetBankId) {
      throw new HttpError("Verified bank assignment is required", 400);
    }
    assertBankScope(actor, targetBankId);

    const team = await withTenantTransaction(actor, async (tx) => {
      const sportRes = await tx.query<{ id: string; is_active: boolean }>(
        "SELECT id, is_active FROM sports WHERE slug = $1 LIMIT 1",
        [input.sportSlug]
      );
      const sport = sportRes.rows[0];
      if (!sport) throw new HttpError("Sport not found", 404);
      if (!sport.is_active) {
        throw new HttpError(
          "Only active pilot sports (football) can register teams in MVP",
          400
        );
      }

      const inserted = await tx.query<{
        id: string;
        name: string;
        short_code: string;
      }>(
        `INSERT INTO teams (
           bank_id, sport_id, name, short_code, captain_name, coach_name, primary_color, created_by
         )
         VALUES ($1, $2, $3, UPPER($4), $5, $6, $7, $8)
         RETURNING id, name, short_code`,
        [
          targetBankId,
          sport.id,
          input.name,
          input.shortCode,
          input.captainName || null,
          input.coachName || null,
          input.primaryColor || null,
          actor.id,
        ]
      );

      const createdTeam = inserted.rows[0]!;
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TEAM_CREATED",
          entityType: "team",
          entityId: createdTeam.id,
          after: {
            bankId: targetBankId,
            name: createdTeam.name,
            shortCode: createdTeam.short_code,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );
      return createdTeam;
    });

    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
