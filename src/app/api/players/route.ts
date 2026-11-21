import { NextResponse } from "next/server";
import { withTenantTransaction } from "@/lib/db/client";
import { assertBankScope, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createPlayerSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";

export async function GET(request: Request) {
  try {
    const actor = await requireRole(["BANK_MANAGER", "ORGANIZER", "SUPER_ADMIN"]);
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId");

    if (actor.role === "BANK_MANAGER") {
      if (!actor.bankId) throw new HttpError("No bank assigned", 403);
      assertBankScope(actor, actor.bankId);
    }

    const rows = await withTenantTransaction(actor, async (tx) => {
      if (actor.role === "BANK_MANAGER") {
        const res = await tx.query(
          `SELECT p.id, p.bank_id, p.primary_team_id, p.full_name, p.position, p.jersey_number, p.birth_year
           FROM players p
           WHERE p.bank_id = $1 AND p.is_active = TRUE
             ${teamId ? "AND p.primary_team_id = $2" : ""}
           ORDER BY p.jersey_number ASC NULLS LAST, p.full_name ASC`,
          teamId ? [actor.bankId, teamId] : [actor.bankId]
        );
        return res.rows;
      }

      const res = await tx.query(
        `SELECT p.id, p.bank_id, p.primary_team_id, p.full_name, p.position, p.jersey_number, p.birth_year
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
    const actor = await requireRole(["BANK_MANAGER", "SUPER_ADMIN"]);
    const input = createPlayerSchema.parse(await readBoundedJson(request));

    const player = await withTenantTransaction(actor, async (tx) => {
      const teamRes = await tx.query<{ id: string; bank_id: string }>(
        "SELECT id, bank_id FROM teams WHERE id = $1 AND is_active = TRUE LIMIT 1",
        [input.teamId]
      );
      const team = teamRes.rows[0];
      if (!team) throw new HttpError("Team not found", 404);

      assertBankScope(actor, team.bank_id);

      const inserted = await tx.query<{
        id: string;
        full_name: string;
        position: string;
        jersey_number: number | null;
      }>(
        `INSERT INTO players (bank_id, primary_team_id, full_name, position, jersey_number, birth_year)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, full_name, position, jersey_number`,
        [
          team.bank_id,
          team.id,
          input.fullName,
          input.position,
          input.jerseyNumber ?? null,
          input.birthYear ?? null,
        ]
      );
      const p = inserted.rows[0]!;

      await tx.query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
         VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
        [team.id, p.id, p.jersey_number, p.position, input.isCaptain]
      );

      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "PLAYER_REGISTERED",
          entityType: "player",
          entityId: p.id,
          after: { teamId: team.id, bankId: team.bank_id, fullName: p.full_name },
          ipAddress: getClientIp(request),
        },
        tx
      );
      return p;
    });

    return NextResponse.json({ player }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
