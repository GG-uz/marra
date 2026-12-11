import { NextResponse } from "next/server";
import { ensureLeagueTableTx } from "@/lib/db/tournament-ops";
import { withTenantTransaction } from "@/lib/db/client";
import { listTournaments } from "@/lib/db/queries";
import { getCurrentUser, requireRole } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/security/audit";
import { getClientIp } from "@/lib/security/rate-limit";
import { createTournamentSchema } from "@/lib/validation/schemas";
import { getTierRankingPolicy } from "@/lib/domain/non-elo-engine";
import { resolveTournamentIsRated } from "@/lib/domain/divisions";
import {
  DEFAULT_PILOT_RANKING_POLICY,
  type ScoringMode,
  type TournamentTier,
} from "@/types/domain";
import {
  assertSameOrigin,
  handleApiError,
  HttpError,
  readBoundedJson,
} from "@/lib/http";
import { slugify } from "@/lib/format";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const actor = await getCurrentUser();
    const tournaments = await listTournaments({
      sportSlug: searchParams.get("sport") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      seasonSlug: searchParams.get("season") ?? undefined,
      actor,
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
    const input = createTournamentSchema.parse(await readBoundedJson(request));

    const organizerId =
      actor.role === "SUPER_ADMIN" && input.organizerId
        ? input.organizerId
        : actor.id;

    const tournament = await withTenantTransaction(actor, async (tx) => {
      const seasonRes = await tx.query<{ id: string; is_active: boolean }>(
        "SELECT id, is_active FROM seasons WHERE id = $1 LIMIT 1",
        [input.seasonId]
      );
      const season = seasonRes.rows[0];
      if (!season) throw new HttpError("Season not found", 404);
      if (!season.is_active) {
        throw new HttpError(
          "Cannot create tournaments in a closed historical season",
          409
        );
      }

      if (actor.role === "SUPER_ADMIN" && input.organizerId) {
        const orgUserRes = await tx.query<{ id: string }>(
          `SELECT u.id
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE u.id = $1 AND u.is_active = TRUE AND r.code IN ('ORGANIZER', 'SUPER_ADMIN')
           LIMIT 1`,
          [input.organizerId]
        );
        if (orgUserRes.rows.length === 0) {
          throw new HttpError(
            "Assigned organizer must be an active ORGANIZER or SUPER_ADMIN account",
            400
          );
        }
      }

      const sportRes = await tx.query<{
        id: string;
        is_active: boolean;
        default_scoring_mode: ScoringMode;
      }>(
        "SELECT id, is_active, default_scoring_mode FROM disciplines WHERE slug = $1 LIMIT 1",
        [input.sportSlug]
      );
      const sport = sportRes.rows[0];
      if (!sport) throw new HttpError("Discipline not found", 404);
      if (!sport.is_active) {
        throw new HttpError("Only active disciplines can host tournaments", 400);
      }

      const scoringMode: ScoringMode =
        input.scoringMode ?? sport.default_scoring_mode;
      const tier: TournamentTier = input.tier;
      // OPEN (cross-division) tournaments are exhibition events and never move ratings.
      const isRated = resolveTournamentIsRated(input.division, input.isRated);
      const rankingPolicy =
        scoringMode === "NON_ELO"
          ? getTierRankingPolicy(tier)
          : DEFAULT_PILOT_RANKING_POLICY;

      let slug = slugify(input.name) || `tournament-${Date.now().toString(36)}`;
      const slugExists = await tx.query<{ id: string }>(
        "SELECT id FROM tournaments WHERE slug = $1 LIMIT 1",
        [slug]
      );
      if (slugExists.rows.length > 0) {
        slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      }

      const inserted = await tx.query<{
        id: string;
        slug: string;
        name: string;
        scoring_mode: ScoringMode;
        tier: TournamentTier;
        is_rated: boolean;
        division: string;
      }>(
        `INSERT INTO tournaments (
           season_id, discipline_id, organizer_id, name, slug,
           description_ru, description_uz, rules_ru, rules_uz,
           format, status, scoring_mode, tier, is_rated, ranking_policy_json,
           max_teams, min_roster_size, max_roster_size,
           starts_at, ends_at, division
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, $18, $19, $20, $21)
         RETURNING id, slug, name, scoring_mode, tier, is_rated, division`,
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
          scoringMode,
          tier,
          isRated,
          JSON.stringify(rankingPolicy),
          input.maxTeams,
          input.minRosterSize,
          input.maxRosterSize,
          input.startsAt ?? null,
          input.endsAt ?? null,
          input.division,
        ]
      );

      const created = inserted.rows[0]!;
      await ensureLeagueTableTx(tx, created.id);
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "TOURNAMENT_CREATED",
          entityType: "tournament",
          entityId: created.id,
          after: {
            name: created.name,
            format: input.format,
            status: input.status,
            scoringMode: created.scoring_mode,
            tier: created.tier,
            isRated: created.is_rated,
            division: created.division,
          },
          ipAddress: getClientIp(request),
        },
        tx
      );
      return created;
    });

    return NextResponse.json({ tournament }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
