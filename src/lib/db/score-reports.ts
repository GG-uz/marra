import { withTenantTransaction } from "@/lib/db/client";
import { confirmMatchResultTx } from "@/lib/db/tournament-ops";
import { writeAuditLog } from "@/lib/security/audit";
import { AuthorizationError } from "@/lib/auth/session";
import { HttpError } from "@/lib/http";
import type { SessionUser } from "@/types/domain";

/**
 * Friendly matches (outside any tournament) are scored by the two teams
 * (PLAN.md 6.46): each side sends its score and a photo. Same score -> the
 * match is confirmed. Different scores -> "dispute": MARRA sets the final
 * score or removes the match. No points while the dispute is open.
 */

export type ScoreReportOutcome =
  | "WAITING_FOR_OPPONENT"
  | "CONFIRMED"
  | "DISPUTED";

type FriendlyScope = {
  id: string;
  tournament_id: string | null;
  status: string;
  result_confirmed_at: string | null;
  disputed_at: string | null;
  home_org_id: string | null;
  away_org_id: string | null;
  photos_blocked: boolean;
};

const SCOPE_SQL = `
  SELECT m.id, m.tournament_id, m.status, m.result_confirmed_at, m.disputed_at,
         ht.organization_id AS home_org_id, at.organization_id AS away_org_id,
         EXISTS (
           SELECT 1 FROM teams tm
           JOIN organizations o ON o.id = tm.organization_id
           WHERE tm.id IN (m.home_team_id, m.away_team_id)
             AND o.type = 'SCHOOL'
             AND o.match_photos_consent_at IS NULL
         ) AS photos_blocked
  FROM matches m
  LEFT JOIN teams ht ON ht.id = m.home_team_id
  LEFT JOIN teams at ON at.id = m.away_team_id
  WHERE m.id = $1
  LIMIT 1`;

/** Checks that `actor` may report the score of this friendly match right now. */
export async function assertCanReportScore(matchId: string, actor: SessionUser) {
  const orgId = actor.organizationId ?? actor.bankId;
  if (actor.role !== "ORG_MANAGER" || !orgId || actor.bankStatus !== "VERIFIED") {
    throw new AuthorizationError(
      "Only a verified organization manager can report a match score",
      403
    );
  }
  return withTenantTransaction(actor, async (tx) => {
    const scope = (await tx.query<FriendlyScope>(SCOPE_SQL, [matchId])).rows[0];
    if (!scope) throw new HttpError("Match not found", 404);
    if (scope.tournament_id !== null) {
      throw new HttpError("Only friendly matches are scored by the teams", 409);
    }
    if (scope.home_org_id !== orgId && scope.away_org_id !== orgId) {
      throw new AuthorizationError("Your organization does not play in this match", 403);
    }
    if (scope.status === "CANCELLED" || scope.result_confirmed_at !== null) {
      throw new HttpError("Match result already confirmed", 409);
    }
    if (scope.disputed_at !== null) {
      throw new HttpError("The score is disputed: MARRA will decide", 409);
    }
    return { photosBlocked: scope.photos_blocked };
  });
}

/**
 * Saves (or replaces) the actor's report, then settles the match when both
 * sides have reported. The photo must already be validated and stored.
 */
export async function submitScoreReport(params: {
  matchId: string;
  homeScore: number;
  awayScore: number;
  photoUrl: string | null;
  actor: SessionUser;
  ipAddress?: string | null;
}): Promise<{ outcome: ScoreReportOutcome }> {
  const { actor } = params;
  const orgId = (actor.organizationId ?? actor.bankId)!;
  const { photosBlocked } = await assertCanReportScore(params.matchId, actor);
  if (photosBlocked && params.photoUrl) {
    throw new HttpError("A school in this match has not allowed match photos", 403);
  }
  if (!photosBlocked && !params.photoUrl) {
    throw new HttpError("A match photo is required", 400);
  }

  await withTenantTransaction(actor, async (tx) => {
    await tx.query(
      `INSERT INTO match_score_reports
         (match_id, organization_id, home_score, away_score, photo_url, reported_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (match_id, organization_id) DO UPDATE
         SET home_score = EXCLUDED.home_score,
             away_score = EXCLUDED.away_score,
             photo_url = EXCLUDED.photo_url,
             reported_by = EXCLUDED.reported_by,
             updated_at = NOW()`,
      [params.matchId, orgId, params.homeScore, params.awayScore, params.photoUrl, actor.id]
    );
    await writeAuditLog(
      {
        actorUserId: actor.id,
        actorRole: actor.role,
        action: "MATCH_SCORE_REPORTED",
        entityType: "match",
        entityId: params.matchId,
        after: { organizationId: orgId, homeScore: params.homeScore, awayScore: params.awayScore },
        ipAddress: params.ipAddress,
      },
      tx
    );
  });

  // Compare the two reports with MARRA's rights (a team cannot read the
  // other side's report), under a lock so two last reports settle once.
  const settle = await withTenantTransaction(
    { ...actor, role: "SUPER_ADMIN" },
    async (tx) => {
      const scope = (
        await tx.query<FriendlyScope>(`${SCOPE_SQL.replace("LIMIT 1", "FOR UPDATE OF m")}`, [
          params.matchId,
        ])
      ).rows[0];
      if (!scope || scope.result_confirmed_at !== null) {
        return { kind: "DONE" as const };
      }
      if (scope.disputed_at !== null) return { kind: "DISPUTED" as const };
      const reports = (
        await tx.query<{ organization_id: string; home_score: number; away_score: number }>(
          `SELECT organization_id, home_score, away_score
           FROM match_score_reports
           WHERE match_id = $1 AND organization_id = ANY($2::uuid[])`,
          [params.matchId, [scope.home_org_id, scope.away_org_id]]
        )
      ).rows;
      if (reports.length < 2) return { kind: "WAITING" as const };
      const [a, b] = reports;
      if (a!.home_score === b!.home_score && a!.away_score === b!.away_score) {
        return { kind: "AGREED" as const, homeScore: a!.home_score, awayScore: a!.away_score };
      }
      await tx.query("UPDATE matches SET disputed_at = NOW() WHERE id = $1", [params.matchId]);
      await writeAuditLog(
        {
          actorUserId: actor.id,
          actorRole: actor.role,
          action: "MATCH_SCORE_DISPUTED",
          entityType: "match",
          entityId: params.matchId,
          after: {
            reports: reports.map((r) => ({
              organizationId: r.organization_id,
              homeScore: r.home_score,
              awayScore: r.away_score,
            })),
          },
          ipAddress: params.ipAddress,
        },
        tx
      );
      return { kind: "DISPUTED" as const };
    }
  );

  if (settle.kind === "WAITING") return { outcome: "WAITING_FOR_OPPONENT" };
  if (settle.kind === "DISPUTED") return { outcome: "DISPUTED" };
  if (settle.kind === "DONE") return { outcome: "CONFIRMED" };

  try {
    await confirmMatchResultTx({
      matchId: params.matchId,
      homeScore: settle.homeScore,
      awayScore: settle.awayScore,
      actor,
      ipAddress: params.ipAddress,
      viaTeamAgreement: true,
    });
  } catch (error) {
    // The other side's request confirmed it a moment earlier.
    if (!(error instanceof HttpError && error.message === "Match result already confirmed")) {
      throw error;
    }
  }
  return { outcome: "CONFIRMED" };
}

/**
 * MARRA settles a disputed friendly: either the final score (rated as usual)
 * or the match is removed completely.
 */
export async function resolveScoreDispute(params: {
  matchId: string;
  action: "SET_SCORE" | "REMOVE";
  homeScore?: number;
  awayScore?: number;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError("Only a super administrator can settle a disputed score", 403);
  }
  const scope = await withTenantTransaction(params.actor, async (tx) =>
    (await tx.query<FriendlyScope>(SCOPE_SQL, [params.matchId])).rows[0]
  );
  if (!scope) throw new HttpError("Match not found", 404);
  if (scope.disputed_at === null || scope.result_confirmed_at !== null) {
    throw new HttpError("This match has no open score dispute", 409);
  }

  if (params.action === "SET_SCORE") {
    if (params.homeScore === undefined || params.awayScore === undefined) {
      throw new HttpError("Final score is required", 400);
    }
    return confirmMatchResultTx({
      matchId: params.matchId,
      homeScore: params.homeScore,
      awayScore: params.awayScore,
      notes: "Score dispute settled by MARRA",
      actor: params.actor,
      ipAddress: params.ipAddress,
    });
  }

  await withTenantTransaction(params.actor, async (tx) => {
    await tx.query("DELETE FROM matches WHERE id = $1 AND result_confirmed_at IS NULL", [
      params.matchId,
    ]);
    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "MATCH_REMOVED_AFTER_DISPUTE",
        entityType: "match",
        entityId: params.matchId,
        ipAddress: params.ipAddress,
      },
      tx
    );
  });
  return { removed: true };
}

export interface DisputedMatchItem {
  matchId: string;
  disciplineNameRu: string;
  disciplineNameUz: string;
  homeTeamName: string;
  awayTeamName: string;
  homeOrgShortName: string;
  awayOrgShortName: string;
  scheduledAt: string | null;
  disputedAt: string;
  reports: {
    organizationShortName: string;
    homeScore: number;
    awayScore: number;
    photoUrl: string | null;
    reportedAt: string;
  }[];
}

/** Open score disputes for the admin panel, oldest first. */
export async function listDisputedMatches(actor: SessionUser): Promise<DisputedMatchItem[]> {
  if (actor.role !== "SUPER_ADMIN") return [];
  return withTenantTransaction(actor, async (tx) => {
    const matches = (
      await tx.query<{
        id: string;
        discipline_name_ru: string;
        discipline_name_uz: string;
        home_team_name: string;
        away_team_name: string;
        home_org_short: string;
        away_org_short: string;
        scheduled_at: string | null;
        disputed_at: string;
      }>(
        `SELECT m.id, d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
                ht.name AS home_team_name, at.name AS away_team_name,
                ho.short_name AS home_org_short, ao.short_name AS away_org_short,
                m.scheduled_at, m.disputed_at
         FROM matches m
         JOIN disciplines d ON d.id = m.discipline_id
         JOIN teams ht ON ht.id = m.home_team_id
         JOIN teams at ON at.id = m.away_team_id
         JOIN organizations ho ON ho.id = ht.organization_id
         JOIN organizations ao ON ao.id = at.organization_id
         WHERE m.disputed_at IS NOT NULL AND m.result_confirmed_at IS NULL
         ORDER BY m.disputed_at ASC
         LIMIT 50`
      )
    ).rows;
    if (matches.length === 0) return [];
    const reports = (
      await tx.query<{
        match_id: string;
        short_name: string;
        home_score: number;
        away_score: number;
        photo_url: string | null;
        updated_at: string;
      }>(
        `SELECT r.match_id, o.short_name, r.home_score, r.away_score, r.photo_url, r.updated_at
         FROM match_score_reports r
         JOIN organizations o ON o.id = r.organization_id
         WHERE r.match_id = ANY($1::uuid[])
         ORDER BY r.updated_at ASC`,
        [matches.map((m) => m.id)]
      )
    ).rows;
    return matches.map((m) => ({
      matchId: m.id,
      disciplineNameRu: m.discipline_name_ru,
      disciplineNameUz: m.discipline_name_uz,
      homeTeamName: m.home_team_name,
      awayTeamName: m.away_team_name,
      homeOrgShortName: m.home_org_short,
      awayOrgShortName: m.away_org_short,
      scheduledAt: m.scheduled_at ? new Date(m.scheduled_at).toISOString() : null,
      disputedAt: new Date(m.disputed_at).toISOString(),
      reports: reports
        .filter((r) => r.match_id === m.id)
        .map((r) => ({
          organizationShortName: r.short_name,
          homeScore: r.home_score,
          awayScore: r.away_score,
          photoUrl: r.photo_url,
          reportedAt: new Date(r.updated_at).toISOString(),
        })),
    }));
  });
}
