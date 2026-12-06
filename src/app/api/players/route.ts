import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { createPlayerTx } from "@/lib/db/tournament-ops";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { checkRateLimitAsync, getClientIp } from "@/lib/security/rate-limit";
import { createPlayerSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function GET(request: Request) {
  try {
    const actor = await requireRole(["ORG_MANAGER", "ORGANIZER", "SUPER_ADMIN"]);
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId");

    if (actor.role === "ORG_MANAGER") {
      if (!actor.bankId) throw new HttpError("No organization assigned", 403);
      assertBankScope(actor, actor.bankId);
    }

    const rows = await withTenantTransaction(actor, async (tx) => {
      if (actor.role === "ORG_MANAGER") {
        const res = await tx.query(
          `SELECT p.id, p.organization_id AS bank_id, p.primary_team_id, p.full_name,
                  p.position, p.jersey_number, p.birth_year,
                  p.hemis_student_id, p.hemis_certificate_url, p.hemis_verified_at, p.hemis_verified_by,
                p.school_class
           FROM players p
           WHERE p.organization_id = $1 AND p.is_active = TRUE
             ${teamId ? "AND p.primary_team_id = $2" : ""}
           ORDER BY p.jersey_number ASC NULLS LAST, p.full_name ASC`,
          teamId ? [actor.bankId, teamId] : [actor.bankId]
        );
        return res.rows;
      }

      const res = await tx.query(
        `SELECT p.id, p.organization_id AS bank_id, p.primary_team_id, p.full_name,
                p.position, p.jersey_number, p.birth_year,
                p.hemis_student_id, p.hemis_certificate_url, p.hemis_verified_at, p.hemis_verified_by,
                p.school_class
         FROM players p
         WHERE p.is_active = TRUE
           ${teamId ? "AND p.primary_team_id = $1" : ""}
         ORDER BY p.jersey_number ASC NULLS LAST, p.full_name ASC`,
        teamId ? [teamId] : []
      );
      return res.rows;
    });

    return NextResponse.json(
      { players: rows },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORG_MANAGER", "SUPER_ADMIN"]);
    const rl = await checkRateLimitAsync(`player-create:${actor.id}`, 40, 60_000);
    if (!rl.allowed) {
      throw new HttpError(
        `Too many player registrations. Retry in ${rl.retryAfterSeconds}s`,
        429
      );
    }
    const input = createPlayerSchema.parse(await readBoundedJson(request));

    const player = await createPlayerTx({
      teamId: input.teamId,
      fullName: input.fullName,
      position: input.position,
      jerseyNumber: input.jerseyNumber ?? null,
      birthYear: input.birthYear ?? null,
      isCaptain: input.isCaptain,
      hemisStudentId: input.hemisStudentId ?? null,
      hemisCertificateUrl: input.hemisCertificateUrl ?? null,
      schoolClass: input.schoolClass ?? null,
      guardianConsent: input.guardianConsent,
      actor,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ player }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
