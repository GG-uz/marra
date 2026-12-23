import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { createTeamSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const bankId = searchParams.get("organizationId") ?? searchParams.get("bankId");
    const params: unknown[] = [];
    const whereClause = bankId
      ? (params.push(bankId),
        "WHERE t.organization_id = $1 AND t.is_active = TRUE AND b.status = 'VERIFIED'")
      : "WHERE t.is_active = TRUE AND b.status = 'VERIFIED'";

    const res = await withTenantTransaction(null, (tx) =>
      tx.query(
        `SELECT t.id, t.organization_id AS bank_id, b.name AS bank_name, b.slug AS bank_slug,
                t.discipline_id AS sport_id, sp.slug AS sport_slug, t.name, t.short_code,
                t.primary_color
         FROM teams t
         JOIN organizations b ON b.id = t.organization_id
         JOIN disciplines sp ON sp.id = t.discipline_id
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
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const rl = await checkRateLimitAsync(`team-create:${actor.id}`, 20, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many team creation requests. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const rawBody = await readBoundedJson<Record<string, unknown>>(request);
    const input = createTeamSchema.parse(rawBody);

    const targetBankId =
      actor.role === "SUPER_ADMIN" &&
      (typeof rawBody.organizationId === "string" || typeof rawBody.bankId === "string")
        ? ((rawBody.organizationId as string | undefined) ??
          (rawBody.bankId as string | undefined))
        : actor.bankId;
    if (!targetBankId) {
      throw new HttpError("Verified organization assignment is required", 400);
    }
    assertBankScope(actor, targetBankId);

    const team = await withTenantTransaction(actor, async (tx) => {
      const sportRes = await tx.query<{ id: string; is_active: boolean }>(
        "SELECT id, is_active FROM disciplines WHERE slug = $1 LIMIT 1",
        [input.sportSlug]
      );
      const sport = sportRes.rows[0];
      if (!sport) throw new HttpError("Discipline not found", 404);
      if (!sport.is_active) {
        throw new HttpError(
          "Only active disciplines can register teams",
          400
        );
      }

      // Pupils: only full name + class of consented players is stored, so a school
      // team keeps no free-text captain or coach name.
      const orgRes = await tx.query<{ type: string }>(
        "SELECT type FROM organizations WHERE id = $1",
        [targetBankId]
      );
      const isSchool = orgRes.rows[0]?.type === "SCHOOL";

      const inserted = await tx.query<{
        id: string;
        name: string;
        short_code: string;
      }>(
        `INSERT INTO teams (
           organization_id, discipline_id, name, short_code, captain_name, coach_name, primary_color, created_by
         )
         VALUES ($1, $2, $3, UPPER($4), $5, $6, $7, $8)
         RETURNING id, name, short_code`,
        [
          targetBankId,
          sport.id,
          input.name,
          input.shortCode,
          isSchool ? null : input.captainName || null,
          isSchool ? null : input.coachName || null,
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
