import { NextResponse } from "next/server";
import { query } from "@/lib/db/client";
import { listTournaments } from "@/lib/db/queries";
import { requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createTournamentSchema } from "@/lib/validation/schemas";
import { assertSameOrigin, handleApiError, HttpError } from "@/lib/http";
import { slugify } from "@/lib/format";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tournaments = await listTournaments({
      sportSlug: searchParams.get("sport") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      seasonSlug: searchParams.get("season") ?? undefined,
    });
    return NextResponse.json({ tournaments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["ORGANIZER", "SUPER_ADMIN"]);
    const input = createTournamentSchema.parse(await request.json());

    const sportRes = await query<{ id: string; is_active: boolean }>(
      "SELECT id, is_active FROM sports WHERE slug = $1 LIMIT 1",
      [input.sportSlug]
    );
    const sport = sportRes.rows[0];
    if (!sport) throw new HttpError("Sport not found", 404);
    if (!sport.is_active) {
      throw new HttpError("Only active pilot sports can host tournaments in MVP", 400);
    }

    const organizerId =
      actor.role === "SUPER_ADMIN" && input.organizerId
        ? input.organizerId
        : actor.id;

    let slug = slugify(input.name) || `tournament-${Date.now().toString(36)}`;
    const slugExists = await query<{ id: string }>(
      "SELECT id FROM tournaments WHERE slug = $1 LIMIT 1",
      [slug]
    );
    if (slugExists.rows.length > 0) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }

    const inserted = await query<{ id: string; slug: string; name: string }>(
      `INSERT INTO tournaments (
         season_id, sport_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, max_teams, min_roster_size, max_roster_size,
         starts_at, ends_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id, slug, name`,
      [
        input.seasonId,
        sport.id,
        organizerId,
        input.name,
        slug,
        input.descriptionRu,
        input.descriptionUz,
        input.rulesRu,
        input.rulesUz,
        input.format,
        input.status,
        input.maxTeams,
        input.minRosterSize,
        input.maxRosterSize,
        input.startsAt ?? null,
        input.endsAt ?? null,
      ]
    );

    const tournament = inserted.rows[0]!;
    await writeAuditLog({
      actorUserId: actor.id,
      actorRole: actor.role,
      action: "TOURNAMENT_CREATED",
      entityType: "tournament",
      entityId: tournament.id,
      after: { name: tournament.name, format: input.format, status: input.status },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ tournament }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
