import { withTenantTransaction, type DbClient } from "@/lib/db/client";
import {
  computeGroupStandings,
  resolveKnockoutMatch,
  type GroupMatchInput,
  type GroupTeamInput,
} from "@/lib/domain/tournament-engine";
import {
  MIN_RATING,
  START_RATING,
  calculateEloMatch,
  canMatchBeRated,
  type EloMatchOutcome,
  type EloMatchResult,
} from "@/lib/domain/elo-engine";
import {
  computeNonEloTournamentAwards,
  MATCH_TOURNAMENT_PLACEMENT_BONUS,
  computeTournamentRankingAwards,
  getTierRankingPolicy,
  normalizeRankingPolicy,
  type ComputedNonEloAward,
  type TournamentParticipantPlacement,
} from "@/lib/domain/non-elo-engine";
import { computeSeasonReset } from "@/lib/domain/season-engine";
import {
  divisionAcceptsOrganization,
  isCrossDivisionMatch,
} from "@/lib/domain/divisions";
import { writeAuditLog } from "@/lib/security/audit";
import { HttpError } from "@/lib/http";
import {
  AuthorizationError,
  assertBankScope,
  assertTournamentManager,
} from "@/lib/auth/session";
import { slugify } from "@/lib/format";
import type {
  CorporateKind,
  MatchStage,
  MatchStatus,
  MatchType,
  OrganizationType,
  RankingPolicy,
  ScoringMode,
  SessionUser,
  TournamentDivision,
  TournamentTier,
} from "@/types/domain";

export type MatchRatingStatus =
  | "APPLIED"
  | "ANTI_FARM_BLOCKED"
  | "QUALIFICATION_UNRATED"
  | "UNRATED"
  | "ALREADY_RATED"
  | "CORRECTED";

function resolveEffectiveTournamentPolicy(
  rawPolicy: Partial<RankingPolicy> | null,
  scoringMode: ScoringMode,
  tier: TournamentTier
): RankingPolicy {
  if (scoringMode === "NON_ELO") {
    if (!rawPolicy || rawPolicy.isPilotPolicy === true) {
      return getTierRankingPolicy(tier);
    }
    return normalizeRankingPolicy(rawPolicy, tier);
  }
  // Tournaments played for match points end with the fixed placement bonus.
  return { ...MATCH_TOURNAMENT_PLACEMENT_BONUS };
}

/**
 * Atomically applies Non-ELO tournament/olympiad M-point awards into
 * `organization_discipline_ratings` (always starting from START_RATING = 1000 for new rows)
 * and appends immutable `NON_ELO_TOURNAMENT` entries into `rating_ledger`.
 */
async function applyNonEloAwardsToRatingsTx(
  tx: DbClient,
  params: {
    seasonId: string;
    disciplineId: string;
    tournamentId: string;
    tier: TournamentTier;
    awards: readonly ComputedNonEloAward[];
    scoresByOrg?: ReadonlyMap<string, number | null>;
    /** False for the placement bonus: it is not another played event. */
    countAsEvent?: boolean;
  }
) {
  const eventIncrement = params.countAsEvent === false ? 0 : 1;
  const orderedAwards = params.awards.toSorted((a, b) =>
    a.organizationId.localeCompare(b.organizationId)
  );
  const ledgerEntries: {
    organizationId: string;
    ratingBefore: number;
    delta: number;
    ratingAfter: number;
  }[] = [];

  for (const award of orderedAwards) {
    const existingRes = await tx.query<{
      id: string;
      rating_m: number;
      peak_rating_m: number;
      rated_events_count: number;
    }>(
      `SELECT id, rating_m, peak_rating_m, rated_events_count
       FROM organization_discipline_ratings
       WHERE season_id = $1 AND organization_id = $2 AND discipline_id = $3
       FOR UPDATE`,
      [params.seasonId, award.organizationId, params.disciplineId]
    );
    const existing = existingRes.rows[0];

    // New rows ALWAYS start from START_RATING = 1000 so M-scale stays consistent in Overall rankings
    const ratingBefore = existing ? Number(existing.rating_m) : START_RATING;
    const ratingAfter = ratingBefore + award.pointsAwarded;
    const peakAfter = Math.max(
      existing ? Number(existing.peak_rating_m) : START_RATING,
      ratingAfter
    );

    if (existing) {
      await tx.query(
        `UPDATE organization_discipline_ratings
         SET rating_m = $2,
             peak_rating_m = $3,
             rated_events_count = rated_events_count + $4,
             updated_at = NOW()
         WHERE id = $1`,
        [existing.id, ratingAfter, peakAfter, eventIncrement]
      );
    } else {
      await tx.query(
        `INSERT INTO organization_discipline_ratings (
           season_id, organization_id, discipline_id,
           rating_m, peak_rating_m, rated_events_count, wins, draws, losses
         )
         VALUES ($1, $2, $3, $4, $5, $6, 0, 0, 0)`,
        [
          params.seasonId,
          award.organizationId,
          params.disciplineId,
          ratingAfter,
          peakAfter,
          eventIncrement,
        ]
      );
    }

    const score = params.scoresByOrg?.get(award.organizationId) ?? null;
    await tx.query(
      `INSERT INTO rating_ledger (
         season_id, organization_id, discipline_id, source_type, source_id,
         rating_before, delta, rating_after, meta_json, created_at
       )
       VALUES ($1, $2, $3, 'NON_ELO_TOURNAMENT', $4, $5, $6, $7, $8::jsonb, clock_timestamp())`,
      [
        params.seasonId,
        award.organizationId,
        params.disciplineId,
        params.tournamentId,
        ratingBefore,
        award.pointsAwarded,
        ratingAfter,
        JSON.stringify({
          tournamentId: params.tournamentId,
          tier: params.tier,
          placement: award.placement,
          teamId: award.teamId,
          score,
          policySnapshot: award.policySnapshot,
        }),
      ]
    );

    ledgerEntries.push({
      organizationId: award.organizationId,
      ratingBefore,
      delta: award.pointsAwarded,
      ratingAfter,
    });
  }

  return ledgerEntries;
}

/**
 * Creates a standalone rated or friendly match outside any tournament (`tournament_id = NULL`).
 * Resolves `organization_id` via `teams`, ensures both teams belong to distinct verified
 * organizations in the same discipline, and enforces QUALIFICATION -> is_rated = false.
 */
export async function createStandaloneMatchTx(params: {
  disciplineId: string;
  seasonId?: string;
  homeTeamId: string;
  awayTeamId: string;
  matchType?: MatchType;
  isRated?: boolean;
  stage?: "QUALIFICATION" | "GROUP";
  roundName?: string;
  venueId?: string | null;
  scheduledAt?: string | null;
  notes?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "SUPER_ADMIN" && params.actor.role !== "ORGANIZER") {
    throw new AuthorizationError(
      "Only organizers or super administrators can create standalone matches",
      403
    );
  }
  if (params.homeTeamId === params.awayTeamId) {
    throw new HttpError("Home and away teams must be different", 400);
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const discRes = await tx.query<{
      id: string;
      is_active: boolean;
      category: string;
      default_scoring_mode: ScoringMode;
    }>(
      "SELECT id, is_active, category, default_scoring_mode FROM disciplines WHERE id = $1 LIMIT 1",
      [params.disciplineId]
    );
    const discipline = discRes.rows[0];
    if (!discipline) {
      throw new HttpError("Discipline not found", 404);
    }
    if (!discipline.is_active) {
      throw new HttpError("Discipline is not active", 400);
    }
    if (
      discipline.category !== "SPORTS" ||
      discipline.default_scoring_mode !== "ELO"
    ) {
      throw new HttpError(
        "Standalone 1v1 matches are only supported for active SPORTS ELO disciplines",
        400
      );
    }

    let seasonId = params.seasonId ?? null;
    if (seasonId) {
      const sRes = await tx.query<{ id: string; is_active: boolean }>(
        "SELECT id, is_active FROM seasons WHERE id = $1 LIMIT 1",
        [seasonId]
      );
      const targetSeason = sRes.rows[0];
      if (!targetSeason) {
        throw new HttpError("Season not found", 404);
      }
      if (!targetSeason.is_active) {
        throw new HttpError(
          "Cannot schedule standalone matches in a closed historical season",
          409
        );
      }
    } else {
      const activeSeasonRes = await tx.query<{ id: string }>(
        "SELECT id FROM seasons WHERE is_active = TRUE LIMIT 1"
      );
      seasonId = activeSeasonRes.rows[0]?.id ?? null;
      if (!seasonId) {
        throw new HttpError("No active season found", 400);
      }
    }

    const teamsRes = await tx.query<{
      id: string;
      organization_id: string;
      discipline_id: string;
      is_active: boolean;
      org_status: string;
      org_type: string;
    }>(
      `SELECT t.id, t.organization_id, t.discipline_id, t.is_active, o.status AS org_status,
              o.type AS org_type
       FROM teams t
       JOIN organizations o ON o.id = t.organization_id
       WHERE t.id = ANY($1::uuid[])`,
      [[params.homeTeamId, params.awayTeamId]]
    );

    const homeTeam = teamsRes.rows.find((t) => t.id === params.homeTeamId);
    const awayTeam = teamsRes.rows.find((t) => t.id === params.awayTeamId);
    if (!homeTeam || !awayTeam || !homeTeam.is_active || !awayTeam.is_active) {
      throw new HttpError("Both home and away teams must exist and be active", 404);
    }
    if (homeTeam.org_status !== "VERIFIED" || awayTeam.org_status !== "VERIFIED") {
      throw new HttpError("Both participating organizations must be verified", 400);
    }
    if (
      homeTeam.discipline_id !== params.disciplineId ||
      awayTeam.discipline_id !== params.disciplineId
    ) {
      throw new HttpError(
        "Both teams must belong to the match discipline",
        400
      );
    }
    if (homeTeam.organization_id === awayTeam.organization_id) {
      throw new HttpError(
        "Standalone matches must be played between two different organizations",
        400
      );
    }

    const isQualification =
      params.matchType === "QUALIFICATION" || params.stage === "QUALIFICATION";
    const matchType: MatchType = isQualification
      ? "QUALIFICATION"
      : (params.matchType ?? "FRIENDLY");
    const stage: MatchStage = isQualification
      ? "QUALIFICATION"
      : (params.stage ?? "GROUP");
    // Divisions keep separate ratings: a cross-division match (university vs company) is a
    // friendly exhibition and never moves either division's Elo.
    const isCrossDivision = isCrossDivisionMatch(homeTeam.org_type, awayTeam.org_type);
    const isRated =
      isQualification || isCrossDivision ? false : (params.isRated ?? true);

    const inserted = await tx.query<{
      id: string;
      discipline_id: string;
      season_id: string;
      stage: MatchStage;
      match_type: MatchType;
      is_rated: boolean;
      status: MatchStatus;
    }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, home_team_id, away_team_id, venue_id,
         scheduled_at, status, notes
       )
       VALUES (NULL, $1, $2, $3, $4, $5, $6, 1, $7, $8, $9, $10, 'SCHEDULED', $11)
       RETURNING id, discipline_id, season_id, stage, match_type, is_rated, status`,
      [
        params.disciplineId,
        seasonId,
        stage,
        matchType,
        isRated,
        params.roundName ?? "Rated Match",
        params.homeTeamId,
        params.awayTeamId,
        params.venueId ?? null,
        params.scheduledAt ?? null,
        params.notes || null,
      ]
    );
    const created = inserted.rows[0]!;

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "STANDALONE_MATCH_CREATED",
        entityType: "match",
        entityId: created.id,
        after: {
          disciplineId: created.discipline_id,
          seasonId: created.season_id,
          homeTeamId: params.homeTeamId,
          awayTeamId: params.awayTeamId,
          homeOrganizationId: homeTeam.organization_id,
          awayOrganizationId: awayTeam.organization_id,
          matchType: created.match_type,
          isRated: created.is_rated,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      id: created.id,
      tournamentId: null,
      disciplineId: created.discipline_id,
      seasonId: created.season_id,
      homeTeamId: params.homeTeamId,
      awayTeamId: params.awayTeamId,
      homeOrganizationId: homeTeam.organization_id,
      awayOrganizationId: awayTeam.organization_id,
      stage: created.stage,
      matchType: created.match_type,
      isRated: created.is_rated,
      status: created.status,
    };
  });
}

/**
 * Atomically approves or rejects a bank verification application.
 * Approval creates the verified bank record and activates the representative's BANK_MANAGER account.
 */
export async function reviewBankApplicationTx(params: {
  applicationId: string;
  decision: "APPROVED" | "REJECTED";
  reviewNotes: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const appRes = await tx.query<{
      id: string;
      organization_type: OrganizationType;
      corporate_kind: CorporateKind | null;
      bank_name: string;
      short_name: string;
      bank_slug: string;
      license_number: string | null;
      city: string;
      website_url: string | null;
      description: string;
      applicant_name: string;
      applicant_email: string;
      applicant_phone: string;
      applicant_title: string;
      password_hash: string;
      status: string;
      email_confirmed_at: string | null;
    }>("SELECT * FROM organization_applications WHERE id = $1 FOR UPDATE", [
      params.applicationId,
    ]);

    const app = appRes.rows[0];
    if (!app) {
      throw new HttpError("Organization application not found", 404);
    }
    if (app.status !== "PENDING") {
      throw new HttpError("Application has already been reviewed", 409);
    }

    if (params.decision === "REJECTED") {
      await tx.query(
        `UPDATE organization_applications
         SET status = 'REJECTED', review_notes = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [app.id, params.reviewNotes, params.actor.id]
      );
      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "BANK_APPLICATION_REJECTED",
          entityType: "bank_application",
          entityId: app.id,
          before: { status: "PENDING" },
          after: { status: "REJECTED", reviewNotes: params.reviewNotes },
          ipAddress: params.ipAddress,
        },
        tx
      );
      return {
        status: "REJECTED" as const,
        bankId: null,
        userId: null,
        organizationName: app.bank_name,
        applicantName: app.applicant_name,
        applicantEmail: app.applicant_email,
        applicantPhone: app.applicant_phone,
        reviewNotes: params.reviewNotes,
      };
    }

    // The applicant must have opened the link sent to this email: otherwise
    // anyone could get a manager account under someone else's address.
    if (!app.email_confirmed_at) {
      throw new HttpError("Applicant email is not confirmed yet", 409);
    }

    // Check email uniqueness before creating manager account
    const existingUser = await tx.query<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [app.applicant_email]
    );
    if (existingUser.rows.length > 0) {
      throw new HttpError(
        "A user account with this applicant email already exists",
        409
      );
    }

    const roleRes = await tx.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'ORG_MANAGER' LIMIT 1"
    );
    const managerRoleId = roleRes.rows[0]?.id;
    if (!managerRoleId) {
      throw new Error("ORG_MANAGER role missing in database");
    }

    // Ensure unique slug
    let slug = app.bank_slug || slugify(app.bank_name);
    const slugCheck = await tx.query<{ id: string }>(
      "SELECT id FROM organizations WHERE slug = $1 LIMIT 1",
      [slug]
    );
    if (slugCheck.rows.length > 0) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }

    const orgType: OrganizationType = app.organization_type || "UNIVERSITY";
    const corporateKind: CorporateKind | null =
      orgType === "CORPORATE" ? (app.corporate_kind ?? "COMPANY") : null;

    const bankInsert = await tx.query<{ id: string }>(
      `INSERT INTO organizations (
         name, short_name, slug, type, license_number, city, website_url,
         description_ru, description_uz, status, verified_at, verified_by, corporate_kind
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, 'VERIFIED', NOW(), $9, $10)
       RETURNING id`,
      [
        app.bank_name,
        app.short_name,
        slug,
        orgType,
        app.license_number || null,
        app.city,
        app.website_url || null,
        app.description || "",
        params.actor.id,
        corporateKind,
      ]
    );
    const bankId = bankInsert.rows[0]!.id;

    const userInsert = await tx.query<{ id: string }>(
      `INSERT INTO users (
         email, password_hash, full_name, phone, job_title,
         role_id, organization_id, is_active, email_verified_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, NOW())
       RETURNING id`,
      [
        app.applicant_email.toLowerCase(),
        app.password_hash,
        app.applicant_name,
        app.applicant_phone,
        app.applicant_title,
        managerRoleId,
        bankId,
      ]
    );
    const userId = userInsert.rows[0]!.id;

    await tx.query(
      `UPDATE organization_applications
       SET status = 'APPROVED',
           review_notes = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           approved_organization_id = $4,
           approved_user_id = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [app.id, params.reviewNotes, params.actor.id, bankId, userId]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "BANK_APPLICATION_APPROVED",
        entityType: "bank",
        entityId: bankId,
        before: { applicationId: app.id, status: "PENDING" },
        after: {
          bankId,
          bankSlug: slug,
          organizationType: orgType,
          managerUserId: userId,
          status: "VERIFIED",
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      status: "APPROVED" as const,
      bankId,
      userId,
      bankSlug: slug,
      organizationType: orgType,
      organizationName: app.bank_name,
      applicantName: app.applicant_name,
      applicantEmail: app.applicant_email,
      applicantPhone: app.applicant_phone,
      reviewNotes: params.reviewNotes,
    };
  });
}

/**
 * Recomputes and persists group_memberships standings inside a transaction.
 */
/** Code of the single standings table a round-robin (LEAGUE) tournament gets automatically. */
export const LEAGUE_TABLE_CODE = "L";

/**
 * A round-robin tournament has one table, and the organizer never has to make
 * it: this creates it on first use, puts every approved team in it and attaches
 * every group-stage match that has no table yet. Idempotent; returns the table id,
 * or null when the tournament is not a league.
 */
export async function ensureLeagueTableTx(
  tx: DbClient,
  tournamentId: string
): Promise<string | null> {
  const trn = await tx.query<{ format: string }>(
    "SELECT format FROM tournaments WHERE id = $1",
    [tournamentId]
  );
  if (trn.rows[0]?.format !== "LEAGUE") return null;

  const existing = await tx.query<{ id: string }>(
    `SELECT id FROM tournament_groups WHERE tournament_id = $1
     ORDER BY display_order ASC LIMIT 1`,
    [tournamentId]
  );
  let groupId = existing.rows[0]?.id;
  if (!groupId) {
    const created = await tx.query<{ id: string }>(
      `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
       VALUES ($1, $2, 'League table', 1, 1)
       ON CONFLICT (tournament_id, code) DO UPDATE SET name = tournament_groups.name
       RETURNING id`,
      [tournamentId, LEAGUE_TABLE_CODE]
    );
    groupId = created.rows[0]!.id;
  }

  await tx.query(
    `INSERT INTO group_memberships (tournament_id, group_id, team_id)
     SELECT e.tournament_id, $2, e.team_id
     FROM tournament_entries e
     WHERE e.tournament_id = $1 AND e.status = 'APPROVED'
     ON CONFLICT (tournament_id, team_id) DO NOTHING`,
    [tournamentId, groupId]
  );
  await tx.query(
    `UPDATE matches SET group_id = $2, updated_at = NOW()
     WHERE tournament_id = $1 AND stage = 'GROUP' AND group_id IS NULL`,
    [tournamentId, groupId]
  );
  return groupId;
}

async function syncGroupStandingsTx(tx: DbClient, groupId: string) {
  const [teamsRes, matchesRes] = await Promise.all([
    tx.query<{
      team_id: string;
      team_name: string;
      short_code: string;
      bank_id: string;
      bank_name: string;
      bank_slug: string;
      manual_tiebreak_rank: number | null;
    }>(
      `SELECT gm.team_id, tm.name AS team_name, tm.short_code,
              b.id AS bank_id, b.name AS bank_name, b.slug AS bank_slug,
              gm.manual_tiebreak_rank
       FROM group_memberships gm
       JOIN teams tm ON tm.id = gm.team_id
       JOIN organizations b ON b.id = tm.organization_id
       WHERE gm.group_id = $1`,
      [groupId]
    ),
    tx.query<{
      id: string;
      home_team_id: string | null;
      away_team_id: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      result_confirmed_at: string | null;
    }>(
      `SELECT id, home_team_id, away_team_id, status, home_score, away_score, result_confirmed_at
       FROM matches
       WHERE group_id = $1 AND stage = 'GROUP'`,
      [groupId]
    ),
  ]);

  const groupTeams: GroupTeamInput[] = teamsRes.rows.map((r) => ({
    teamId: r.team_id,
    teamName: r.team_name,
    shortCode: r.short_code,
    bankId: r.bank_id,
    bankName: r.bank_name,
    bankSlug: r.bank_slug,
    manualTiebreakRank: r.manual_tiebreak_rank,
  }));

  const groupMatches: GroupMatchInput[] = matchesRes.rows.map((m) => ({
    id: m.id,
    homeTeamId: m.home_team_id,
    awayTeamId: m.away_team_id,
    status: m.status,
    homeScore: m.home_score,
    awayScore: m.away_score,
    resultConfirmedAt: m.result_confirmed_at
      ? new Date(m.result_confirmed_at).toISOString()
      : null,
  }));

  const standings = computeGroupStandings(groupTeams, groupMatches);

  for (const row of standings) {
    await tx.query(
      `UPDATE group_memberships
       SET played = $3,
           won = $4,
           drawn = $5,
           lost = $6,
           goals_for = $7,
           goals_against = $8,
           goal_difference = $9,
           points = $10,
           updated_at = NOW()
       WHERE group_id = $1 AND team_id = $2`,
      [
        groupId,
        row.teamId,
        row.played,
        row.won,
        row.drawn,
        row.lost,
        row.goalsFor,
        row.goalsAgainst,
        row.goalDifference,
        row.points,
      ]
    );
  }

  return standings;
}

const MATCH_CORRECTION_REASON = "MATCH_RESULT_CORRECTION";

function outcomeRecord(outcome: EloMatchOutcome, side: "HOME" | "AWAY") {
  const won = side === "HOME" ? "HOME_WIN" : "AWAY_WIN";
  return {
    wins: outcome === won ? 1 : 0,
    draws: outcome === "DRAW" ? 1 : 0,
    losses: outcome !== won && outcome !== "DRAW" ? 1 : 0,
  };
}

/**
 * Re-rates an already-rated match whose corrected score changes the outcome.
 *
 * The ledger is append-only, so the fix is written as MANUAL_ADJUSTMENT rows
 * (meta reason MATCH_RESULT_CORRECTION, source_id = match id) that move each
 * side from what it has been credited for this match so far to what the new
 * outcome is worth, computed from the ratings both sides had when the match
 * was first rated. Later matches are not re-chained. Returns null when the
 * outcome is unchanged (a score-only edit does not move Elo).
 */
async function correctMatchEloTx(
  tx: DbClient,
  m: {
    matchId: string;
    seasonId: string;
    disciplineId: string;
    matchType: MatchType;
    homeTeamId: string;
    awayTeamId: string;
    winnerTeamId: string | null;
    homeScore: number;
    awayScore: number;
  }
): Promise<{
  eloResult: EloMatchResult;
  deltas: { home: number; away: number };
} | null> {
  const ledgerRes = await tx.query<{
    organization_id: string;
    source_type: string;
    rating_before: number;
    delta: number;
    side: "HOME" | "AWAY" | null;
    outcome: EloMatchOutcome | null;
  }>(
    `SELECT organization_id, source_type, rating_before, delta,
            meta_json->>'side' AS side, meta_json->>'outcome' AS outcome
     FROM rating_ledger
     WHERE source_id = $1
       AND discipline_id = $2
       AND (source_type = 'ELO_MATCH'
            OR (source_type = 'MANUAL_ADJUSTMENT' AND meta_json->>'reason' = $3))
     ORDER BY created_at ASC, id ASC`,
    [m.matchId, m.disciplineId, MATCH_CORRECTION_REASON]
  );
  const original = ledgerRes.rows.filter((r) => r.source_type === "ELO_MATCH");
  const homeOrig = original.find((r) => r.side === "HOME");
  const awayOrig = original.find((r) => r.side === "AWAY");
  if (!homeOrig || !awayOrig) return null;

  const currentOutcome =
    ledgerRes.rows[ledgerRes.rows.length - 1]?.outcome ?? homeOrig.outcome;
  const newOutcome: EloMatchOutcome =
    m.winnerTeamId === m.homeTeamId
      ? "HOME_WIN"
      : m.winnerTeamId === m.awayTeamId
        ? "AWAY_WIN"
        : "DRAW";
  if (!currentOutcome || currentOutcome === newOutcome) return null;

  const eloResult = calculateEloMatch({
    homeRating: Number(homeOrig.rating_before),
    awayRating: Number(awayOrig.rating_before),
    outcome: newOutcome,
    matchType: m.matchType,
    isRated: true,
  });

  const creditedSoFar = (orgId: string) =>
    ledgerRes.rows
      .filter((r) => r.organization_id === orgId)
      .reduce((sum, r) => sum + Number(r.delta), 0);

  const home = {
    side: "HOME" as const,
    orgId: homeOrig.organization_id,
    opponentOrgId: awayOrig.organization_id,
    adjustment: eloResult.homeDelta - creditedSoFar(homeOrig.organization_id),
  };
  const away = {
    side: "AWAY" as const,
    orgId: awayOrig.organization_id,
    opponentOrgId: homeOrig.organization_id,
    adjustment: eloResult.awayDelta - creditedSoFar(awayOrig.organization_id),
  };
  const sides = [home, away];

  // Same lock order as the first rating to avoid deadlocks.
  const ratingsRes = await tx.query<{
    id: string;
    organization_id: string;
    rating_m: number;
    peak_rating_m: number;
  }>(
    `SELECT id, organization_id, rating_m, peak_rating_m
     FROM organization_discipline_ratings
     WHERE season_id = $1
       AND discipline_id = $2
       AND organization_id = ANY($3::uuid[])
     ORDER BY organization_id ASC
     FOR UPDATE`,
    [
      m.seasonId,
      m.disciplineId,
      sides.map((s) => s.orgId).toSorted((a, b) => a.localeCompare(b)),
    ]
  );

  for (const s of sides) {
    const row = ratingsRes.rows.find((r) => r.organization_id === s.orgId);
    if (!row) {
      throw new HttpError("Rating row for a rated match is missing", 500);
    }
    const before = Number(row.rating_m);
    // Never below the floor; record what was actually applied.
    const after = Math.max(MIN_RATING, before + s.adjustment);
    s.adjustment = after - before;
    const prev = outcomeRecord(currentOutcome, s.side);
    const next = outcomeRecord(newOutcome, s.side);
    await tx.query(
      `UPDATE organization_discipline_ratings
       SET rating_m = $2,
           peak_rating_m = GREATEST(peak_rating_m, $2),
           wins = wins + $3,
           draws = draws + $4,
           losses = losses + $5,
           updated_at = NOW()
       WHERE id = $1`,
      [
        row.id,
        after,
        next.wins - prev.wins,
        next.draws - prev.draws,
        next.losses - prev.losses,
      ]
    );
    await tx.query(
      `INSERT INTO rating_ledger (
         season_id, organization_id, discipline_id, source_type, source_id,
         rating_before, delta, rating_after, meta_json, created_at
       )
       VALUES ($1, $2, $3, 'MANUAL_ADJUSTMENT', $4, $5, $6, $7, $8::jsonb, clock_timestamp())`,
      [
        m.seasonId,
        s.orgId,
        m.disciplineId,
        m.matchId,
        before,
        s.adjustment,
        after,
        JSON.stringify({
          reason: MATCH_CORRECTION_REASON,
          matchId: m.matchId,
          side: s.side,
          outcome: newOutcome,
          previousOutcome: currentOutcome,
          opponentOrganizationId: s.opponentOrgId,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          kFactor: eloResult.kFactor,
        }),
      ]
    );
  }

  return {
    eloResult,
    deltas: { home: home.adjustment, away: away.adjustment },
  };
}

/**
 * Transactionally confirms a match result, recomputes group standings OR advances knockout bracket,
 * updates champion if Final is confirmed, and writes an immutable audit log entry.
 */
/**
 * Who may change a match outside any tournament. Friendlies that came from a
 * challenge are scored by the two teams, and a dispute is settled by MARRA
 * (PLAN.md 6.7, 6.46): an organizer manages neither, only other standalone matches.
 */
export async function assertStandaloneMatchManager(
  tx: DbClient,
  actor: SessionUser,
  matchId: string
): Promise<void> {
  if (actor.role === "SUPER_ADMIN") return;
  if (actor.role !== "ORGANIZER") {
    throw new AuthorizationError(
      "Only an organizer or super administrator can confirm standalone matches",
      403
    );
  }
  const res = await tx.query<{ admin_only: boolean }>(
    `SELECT m.disputed_at IS NOT NULL OR EXISTS (
       SELECT 1 FROM match_challenges mc WHERE mc.resulting_match_id = m.id
     ) AS admin_only
     FROM matches m
     WHERE m.id = $1`,
    [matchId]
  );
  if (res.rows[0]?.admin_only !== false) {
    throw new AuthorizationError(
      "Only a super administrator can change a challenge or disputed match",
      403
    );
  }
}

export async function confirmMatchResultTx(params: {
  matchId: string;
  homeScore: number;
  awayScore: number;
  homePenalties?: number | null;
  awayPenalties?: number | null;
  notes?: string;
  refereeName?: string;
  actor: SessionUser;
  ipAddress?: string | null;
  /**
   * Server-only: both teams of a friendly sent the same score
   * (score-reports.ts). Runs with MARRA's rights; the audit log keeps the
   * real reporting user and role. Never set this from request input.
   */
  viaTeamAgreement?: boolean;
}) {
  const dbActor: SessionUser = params.viaTeamAgreement
    ? { ...params.actor, role: "SUPER_ADMIN" }
    : params.actor;
  return withTenantTransaction(dbActor, async (tx) => {
    const scopeRes = await tx.query<{
      id: string;
      tournament_id: string | null;
      tournament_organizer_id: string | null;
    }>(
      `SELECT m.id, m.tournament_id, t.organizer_id AS tournament_organizer_id
       FROM matches m
       LEFT JOIN tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1`,
      [params.matchId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Match not found", 404);
    }
    if (params.viaTeamAgreement && scope.tournament_id !== null) {
      throw new HttpError("Only friendly matches are scored by the teams", 409);
    }
    if (scope.tournament_id !== null) {
      assertTournamentManager(params.actor, scope.tournament_organizer_id);
    } else if (!params.viaTeamAgreement) {
      await assertStandaloneMatchManager(tx, params.actor, params.matchId);
    }

    const matchRes = await tx.query<{
      id: string;
      tournament_id: string | null;
      discipline_id: string;
      season_id: string;
      season_is_active: boolean;
      discipline_scoring_mode: ScoringMode;
      tournament_organizer_id: string | null;
      tournament_status: string | null;
      tournament_archived_at: string | null;
      tournament_scoring_mode: ScoringMode | null;
      tournament_is_rated: boolean | null;
      group_id: string | null;
      stage: MatchStage;
      match_type: MatchType;
      is_rated: boolean;
      home_team_id: string | null;
      away_team_id: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      home_penalties: number | null;
      away_penalties: number | null;
      winner_team_id: string | null;
      result_confirmed_at: string | null;
      next_match_id: string | null;
      next_match_slot: "HOME" | "AWAY" | null;
      loser_next_match_id: string | null;
      loser_next_match_slot: "HOME" | "AWAY" | null;
    }>(
      `SELECT m.*,
              s.is_active AS season_is_active,
              d.default_scoring_mode AS discipline_scoring_mode,
              t.organizer_id AS tournament_organizer_id,
              t.status AS tournament_status,
              t.archived_at AS tournament_archived_at,
              t.scoring_mode AS tournament_scoring_mode,
              t.is_rated AS tournament_is_rated
       FROM matches m
       JOIN seasons s ON s.id = m.season_id
       JOIN disciplines d ON d.id = m.discipline_id
       LEFT JOIN tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1
       FOR UPDATE OF m`,
      [params.matchId]
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new HttpError("Match not found", 404);
    }

    if (!match.season_is_active) {
      throw new HttpError(
        "Cannot confirm or amend match results in a closed historical season",
        409
      );
    }

    if (
      match.tournament_status === "COMPLETED" ||
      match.tournament_status === "CANCELLED"
    ) {
      throw new HttpError(
        "Cannot modify results of a completed or cancelled tournament",
        409
      );
    }
    if (match.tournament_archived_at !== null) {
      throw new HttpError(
        "Cannot modify results of an archived tournament until restored",
        409
      );
    }
    if (match.status === "CANCELLED") {
      throw new HttpError(
        "Cannot confirm result for a cancelled match; reschedule it first",
        409
      );
    }
    if (params.viaTeamAgreement && match.result_confirmed_at !== null) {
      throw new HttpError("Match result already confirmed", 409);
    }
    if (!match.home_team_id || !match.away_team_id) {
      throw new HttpError(
        "Both teams must be assigned before confirming a match result",
        400
      );
    }

    const rawHomePenalties = params.homePenalties ?? null;
    const rawAwayPenalties = params.awayPenalties ?? null;
    const isNonKnockout =
      match.tournament_id === null ||
      match.stage === "GROUP" ||
      match.stage === "QUALIFICATION";

    if (
      isNonKnockout &&
      (rawHomePenalties !== null || rawAwayPenalties !== null)
    ) {
      throw new HttpError(
        "Penalty shootout scores are only permitted in knockout stage matches",
        400
      );
    }

    // Clear stale shootout scores when a knockout match is decided in regulation time
    const homePenalties =
      !isNonKnockout && params.homeScore === params.awayScore
        ? rawHomePenalties
        : null;
    const awayPenalties =
      !isNonKnockout && params.homeScore === params.awayScore
        ? rawAwayPenalties
        : null;

    let winnerTeamId: string | null = null;
    let knockoutAdvance: ReturnType<typeof resolveKnockoutMatch> | null = null;

    if (isNonKnockout) {
      if (params.homeScore > params.awayScore) {
        winnerTeamId = match.home_team_id;
      } else if (params.awayScore > params.homeScore) {
        winnerTeamId = match.away_team_id;
      }
    } else {
      try {
        knockoutAdvance = resolveKnockoutMatch({
          id: match.id,
          stage: match.stage,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          homeScore: params.homeScore,
          awayScore: params.awayScore,
          homePenalties,
          awayPenalties,
          nextMatchId: match.next_match_id,
          nextMatchSlot: match.next_match_slot,
          loserNextMatchId: match.loser_next_match_id,
          loserNextMatchSlot: match.loser_next_match_slot,
        });
      } catch (err) {
        throw new HttpError(
          err instanceof Error ? err.message : "Invalid knockout result",
          400
        );
      }
      winnerTeamId = knockoutAdvance.winnerTeamId;

      // Guard: amending a knockout winner/loser must NOT corrupt an already LIVE or FINISHED downstream match
      const winnerChanged =
        match.winner_team_id !== null && match.winner_team_id !== winnerTeamId;
      if (winnerChanged) {
        const downstreamIds = [
          match.next_match_id,
          match.loser_next_match_id,
        ].filter((id): id is string => Boolean(id));

        if (downstreamIds.length > 0) {
          const dsRes = await tx.query<{ id: string; status: MatchStatus }>(
            "SELECT id, status FROM matches WHERE id = ANY($1::uuid[]) FOR UPDATE",
            [downstreamIds]
          );
          const lockedDownstream = dsRes.rows.find(
            (r) => r.status === "LIVE" || r.status === "FINISHED"
          );
          if (lockedDownstream) {
            throw new HttpError(
              "Cannot change knockout winner because a downstream match has already started or finished",
              409
            );
          }
        }
      }
    }

    const isAmendment = match.result_confirmed_at !== null;
    const beforeSnapshot = {
      status: match.status,
      homeScore: match.home_score,
      awayScore: match.away_score,
      homePenalties: match.home_penalties,
      awayPenalties: match.away_penalties,
      winnerTeamId: match.winner_team_id,
    };

    await tx.query(
      `UPDATE matches
       SET status = 'FINISHED',
           home_score = $2,
           away_score = $3,
           home_penalties = $4,
           away_penalties = $5,
           winner_team_id = $6,
           result_confirmed_by = $7,
           result_confirmed_at = NOW(),
           notes = COALESCE($8, notes),
           referee_name = COALESCE($9, referee_name),
           updated_at = NOW()
       WHERE id = $1`,
      [
        match.id,
        params.homeScore,
        params.awayScore,
        homePenalties,
        awayPenalties,
        winnerTeamId,
        params.actor.id,
        params.notes || null,
        params.refereeName?.trim() || null,
      ]
    );

    if (match.stage === "GROUP" && match.group_id) {
      await syncGroupStandingsTx(tx, match.group_id);
    }

    if (knockoutAdvance?.winnerAdvance) {
      const col =
        knockoutAdvance.winnerAdvance.slot === "HOME"
          ? "home_team_id"
          : "away_team_id";
      await tx.query(
        `UPDATE matches SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
        [
          knockoutAdvance.winnerAdvance.matchId,
          knockoutAdvance.winnerAdvance.teamId,
        ]
      );
    }

    if (knockoutAdvance?.loserAdvance) {
      const col =
        knockoutAdvance.loserAdvance.slot === "HOME"
          ? "home_team_id"
          : "away_team_id";
      await tx.query(
        `UPDATE matches SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
        [
          knockoutAdvance.loserAdvance.matchId,
          knockoutAdvance.loserAdvance.teamId,
        ]
      );
    }

    if (match.stage === "FINAL" && winnerTeamId && match.tournament_id) {
      await tx.query(
        `UPDATE tournaments SET champion_team_id = $2, updated_at = NOW() WHERE id = $1`,
        [match.tournament_id, winnerTeamId]
      );
    }

    // =========================================================================
    // MARRA ELO Rating Wiring (same PostgreSQL transaction, anti-farm guarded)
    // =========================================================================
    let ratingStatus: MatchRatingStatus = "UNRATED";
    let antiFarmBlocked = false;
    let eloResult: EloMatchResult | null = null;
    let correctionDeltas: { home: number; away: number } | null = null;

    const isQualificationMatch =
      match.match_type === "QUALIFICATION" || match.stage === "QUALIFICATION";
    const isEloEligible =
      match.is_rated === true &&
      !isQualificationMatch &&
      match.discipline_scoring_mode === "ELO" &&
      (match.tournament_id === null ||
        (match.tournament_scoring_mode === "ELO" &&
          match.tournament_is_rated !== false));

    if (isQualificationMatch) {
      ratingStatus = "QUALIFICATION_UNRATED";
    } else if (isEloEligible) {
      const existingLedger = await tx.query<{ id: string }>(
        `SELECT id FROM rating_ledger
         WHERE source_type = 'ELO_MATCH' AND source_id = $1
         LIMIT 1`,
        [match.id]
      );

      if (existingLedger.rows.length > 0) {
        // The match was rated before. If the corrected score flips the outcome,
        // re-rate it from the ratings both sides had when it was first rated.
        const correction = await correctMatchEloTx(tx, {
          matchId: match.id,
          seasonId: match.season_id,
          disciplineId: match.discipline_id,
          matchType: match.match_type,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          winnerTeamId,
          homeScore: params.homeScore,
          awayScore: params.awayScore,
        });
        if (correction) {
          eloResult = correction.eloResult;
          correctionDeltas = correction.deltas;
          ratingStatus = "CORRECTED";
        } else {
          ratingStatus = "ALREADY_RATED";
        }
      } else if (isAmendment) {
        // Never retroactively mint ELO on score amendments of a previously anti-farm-blocked match
        antiFarmBlocked = true;
        ratingStatus = "ANTI_FARM_BLOCKED";
      } else {
        const teamOrgsRes = await tx.query<{
          id: string;
          organization_id: string;
        }>(
          "SELECT id, organization_id FROM teams WHERE id = ANY($1::uuid[])",
          [[match.home_team_id, match.away_team_id]]
        );
        const homeOrgId = teamOrgsRes.rows.find(
          (r) => r.id === match.home_team_id
        )?.organization_id;
        const awayOrgId = teamOrgsRes.rows.find(
          (r) => r.id === match.away_team_id
        )?.organization_id;

        if (homeOrgId && awayOrgId && homeOrgId !== awayOrgId) {
          // Acquire a deterministic transaction-scoped advisory lock per (season, discipline)
          // BEFORE inspecting anti-farm ledger history so concurrent match confirmations serialize cleanly.
          const orderedOrgIds = [homeOrgId, awayOrgId].toSorted((a, b) =>
            a.localeCompare(b)
          );
          await tx.query(
            "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
            [
              `${match.season_id}:${match.discipline_id}`,
              `${orderedOrgIds[0]}:${orderedOrgIds[1]}`,
            ]
          );

          const [recentHomeRes, recentAwayRes] = await Promise.all([
            tx.query<{ opponent_id: string }>(
              `SELECT meta_json->>'opponentOrganizationId' AS opponent_id
               FROM rating_ledger
               WHERE season_id = $1
                 AND discipline_id = $2
                 AND organization_id = $3
                 AND source_type = 'ELO_MATCH'
                 AND (source_id IS NULL OR source_id <> $4)
                 AND meta_json->>'opponentOrganizationId' IS NOT NULL
               ORDER BY created_at DESC
               LIMIT 50`,
              [match.season_id, match.discipline_id, homeOrgId, match.id]
            ),
            tx.query<{ opponent_id: string }>(
              `SELECT meta_json->>'opponentOrganizationId' AS opponent_id
               FROM rating_ledger
               WHERE season_id = $1
                 AND discipline_id = $2
                 AND organization_id = $3
                 AND source_type = 'ELO_MATCH'
                 AND (source_id IS NULL OR source_id <> $4)
                 AND meta_json->>'opponentOrganizationId' IS NOT NULL
               ORDER BY created_at DESC
               LIMIT 50`,
              [match.season_id, match.discipline_id, awayOrgId, match.id]
            ),
          ]);

          const recentHome = recentHomeRes.rows.map((r) => r.opponent_id);
          const recentAway = recentAwayRes.rows.map((r) => r.opponent_id);

          // Anti-farm applies to friendly matches (challenges) only: official
          // MARRA tournament matches always count, even a repeat pairing.
          const isFriendly = match.tournament_id === null;
          if (
            isFriendly &&
            !canMatchBeRated(recentHome, recentAway, homeOrgId, awayOrgId)
          ) {
            antiFarmBlocked = true;
            ratingStatus = "ANTI_FARM_BLOCKED";
          } else {
            // Lock both org rating rows in deterministic UUID order to prevent deadlocks
            const ratingsRes = await tx.query<{
              id: string;
              organization_id: string;
              rating_m: number;
              peak_rating_m: number;
            }>(
              `SELECT id, organization_id, rating_m, peak_rating_m
               FROM organization_discipline_ratings
               WHERE season_id = $1
                 AND discipline_id = $2
                 AND organization_id = ANY($3::uuid[])
               ORDER BY organization_id ASC
               FOR UPDATE`,
              [match.season_id, match.discipline_id, orderedOrgIds]
            );

            const homeRow = ratingsRes.rows.find(
              (r) => r.organization_id === homeOrgId
            );
            const awayRow = ratingsRes.rows.find(
              (r) => r.organization_id === awayOrgId
            );

            const homeRatingBefore = homeRow
              ? Number(homeRow.rating_m)
              : START_RATING;
            const awayRatingBefore = awayRow
              ? Number(awayRow.rating_m)
              : START_RATING;

            const outcome: EloMatchOutcome =
              winnerTeamId === match.home_team_id
                ? "HOME_WIN"
                : winnerTeamId === match.away_team_id
                  ? "AWAY_WIN"
                  : "DRAW";

            eloResult = calculateEloMatch({
              homeRating: homeRatingBefore,
              awayRating: awayRatingBefore,
              outcome,
              matchType: match.match_type,
              isRated: match.is_rated,
            });

            const homeWin = outcome === "HOME_WIN" ? 1 : 0;
            const homeDraw = outcome === "DRAW" ? 1 : 0;
            const homeLoss = outcome === "AWAY_WIN" ? 1 : 0;
            const awayWin = outcome === "AWAY_WIN" ? 1 : 0;
            const awayDraw = outcome === "DRAW" ? 1 : 0;
            const awayLoss = outcome === "HOME_WIN" ? 1 : 0;

            const sides = [
              {
                existing: homeRow,
                orgId: homeOrgId,
                opponentOrgId: awayOrgId,
                before: eloResult.homeBefore,
                delta: eloResult.homeDelta,
                after: eloResult.homeAfter,
                win: homeWin,
                draw: homeDraw,
                loss: homeLoss,
                side: "HOME" as const,
              },
              {
                existing: awayRow,
                orgId: awayOrgId,
                opponentOrgId: homeOrgId,
                before: eloResult.awayBefore,
                delta: eloResult.awayDelta,
                after: eloResult.awayAfter,
                win: awayWin,
                draw: awayDraw,
                loss: awayLoss,
                side: "AWAY" as const,
              },
            ];

            for (const s of sides) {
              const nextPeak = Math.max(
                s.existing ? Number(s.existing.peak_rating_m) : START_RATING,
                s.after
              );
              if (s.existing) {
                await tx.query(
                  `UPDATE organization_discipline_ratings
                   SET rating_m = $2,
                       peak_rating_m = $3,
                       rated_events_count = rated_events_count + 1,
                       wins = wins + $4,
                       draws = draws + $5,
                       losses = losses + $6,
                       updated_at = NOW()
                   WHERE id = $1`,
                  [s.existing.id, s.after, nextPeak, s.win, s.draw, s.loss]
                );
              } else {
                await tx.query(
                  `INSERT INTO organization_discipline_ratings (
                     season_id, organization_id, discipline_id,
                     rating_m, peak_rating_m, rated_events_count, wins, draws, losses
                   )
                   VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $8)`,
                  [
                    match.season_id,
                    s.orgId,
                    match.discipline_id,
                    s.after,
                    nextPeak,
                    s.win,
                    s.draw,
                    s.loss,
                  ]
                );
              }

              await tx.query(
                `INSERT INTO rating_ledger (
                   season_id, organization_id, discipline_id, source_type, source_id,
                   rating_before, delta, rating_after, meta_json, created_at
                 )
                 VALUES ($1, $2, $3, 'ELO_MATCH', $4, $5, $6, $7, $8::jsonb, clock_timestamp())`,
                [
                  match.season_id,
                  s.orgId,
                  match.discipline_id,
                  match.id,
                  s.before,
                  s.delta,
                  s.after,
                  JSON.stringify({
                    matchId: match.id,
                    tournamentId: match.tournament_id,
                    matchType: match.match_type,
                    side: s.side,
                    outcome,
                    opponentOrganizationId: s.opponentOrgId,
                    homeTeamId: match.home_team_id,
                    awayTeamId: match.away_team_id,
                    homeScore: params.homeScore,
                    awayScore: params.awayScore,
                    kFactor: eloResult.kFactor,
                  }),
                ]
              );
            }

            ratingStatus = "APPLIED";
          }
        }
      }
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: isAmendment
          ? "MATCH_RESULT_AMENDED"
          : "MATCH_RESULT_CONFIRMED",
        entityType: "match",
        entityId: match.id,
        before: beforeSnapshot,
        after: {
          status: "FINISHED",
          homeScore: params.homeScore,
          awayScore: params.awayScore,
          homePenalties,
          awayPenalties,
          winnerTeamId,
          advancedTo: knockoutAdvance?.winnerAdvance ?? null,
          ratingStatus,
          ...(correctionDeltas ? { eloCorrection: correctionDeltas } : {}),
          ...(antiFarmBlocked ? { antiFarmBlocked: true } : {}),
          ...(params.viaTeamAgreement ? { confirmedVia: "TEAM_AGREEMENT" } : {}),
          ...(eloResult
            ? {
                elo: {
                  homeDelta: eloResult.homeDelta,
                  awayDelta: eloResult.awayDelta,
                  homeAfter: eloResult.homeAfter,
                  awayAfter: eloResult.awayAfter,
                },
              }
            : {}),
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      matchId: match.id,
      winnerTeamId,
      advancedTo: knockoutAdvance?.winnerAdvance ?? null,
      ratingStatus,
      // For a correction, report the change this amendment made, not the full match delta.
      homeDelta: correctionDeltas?.home ?? eloResult?.homeDelta ?? null,
      awayDelta: correctionDeltas?.away ?? eloResult?.awayDelta ?? null,
      homeRatingAfter: eloResult?.homeAfter ?? null,
      awayRatingAfter: eloResult?.awayAfter ?? null,
      eloResult,
    };
  });
}

/**
 * Officially closes a tournament, validates all required matches are finished,
 * determines placements (1st, 2nd, 3rd, 4th, participants), and atomically awards
 * season bank ranking points using the tournament's immutable policy snapshot.
 */
export async function completeTournamentTx(params: {
  tournamentId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ id: string; organizer_id: string | null }>(
      "SELECT id, organizer_id FROM tournaments WHERE id = $1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      season_id: string;
      discipline_id: string;
      organizer_id: string | null;
      status: string;
      archived_at: string | null;
      format: string;
      scoring_mode: ScoringMode;
      tier: TournamentTier;
      is_rated: boolean;
      ranking_policy_json: Partial<RankingPolicy> | null;
      champion_team_id: string | null;
    }>("SELECT * FROM tournaments WHERE id = $1 FOR UPDATE", [
      params.tournamentId,
    ]);

    const tournament = trnRes.rows[0];
    if (!tournament) {
      throw new HttpError("Tournament not found", 404);
    }

    if (tournament.status === "COMPLETED") {
      throw new HttpError("Tournament is already officially completed", 409);
    }
    if (tournament.status === "CANCELLED") {
      throw new HttpError("Cancelled tournament cannot be completed", 409);
    }
    if (tournament.archived_at !== null) {
      throw new HttpError(
        "Archived tournament cannot be completed until restored",
        409
      );
    }

    const seasonCheck = await tx.query<{ is_active: boolean }>(
      "SELECT is_active FROM seasons WHERE id = $1 LIMIT 1",
      [tournament.season_id]
    );
    if (!seasonCheck.rows[0]?.is_active) {
      throw new HttpError(
        "Cannot complete a tournament belonging to a closed historical season",
        409
      );
    }

    const matchesRes = await tx.query<{
      id: string;
      stage: MatchStage;
      status: MatchStatus;
      home_team_id: string | null;
      away_team_id: string | null;
      winner_team_id: string | null;
      result_confirmed_at: string | null;
    }>(
      `SELECT id, stage, status, home_team_id, away_team_id, winner_team_id, result_confirmed_at
       FROM matches
       WHERE tournament_id = $1`,
      [tournament.id]
    );

    if (matchesRes.rows.length === 0) {
      throw new HttpError(
        "Tournament has no scheduled matches to finalize",
        400
      );
    }

    const unfinished = matchesRes.rows.filter(
      (m) => m.status !== "CANCELLED" && (m.status !== "FINISHED" || !m.result_confirmed_at)
    );
    if (unfinished.length > 0) {
      throw new HttpError(
        `Cannot complete tournament: ${unfinished.length} match(es) are not confirmed finished`,
        400
      );
    }

    const confirmedFinished = matchesRes.rows.filter(
      (m) => m.status === "FINISHED" && m.result_confirmed_at !== null
    );
    if (confirmedFinished.length === 0) {
      throw new HttpError(
        "Cannot complete tournament: at least one confirmed finished match is required",
        400
      );
    }

    if (tournament.format === "LEAGUE") {
      await ensureLeagueTableTx(tx, tournament.id);
    }
    const orphanRes = await tx.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM matches
       WHERE tournament_id = $1 AND stage = 'GROUP' AND group_id IS NULL
         AND status = 'FINISHED'`,
      [tournament.id]
    );
    const orphanCount = Number(orphanRes.rows[0]?.n ?? 0);
    if (orphanCount > 0) {
      throw new HttpError(
        `Cannot complete tournament: ${orphanCount} played match(es) are not in any group table`,
        409
      );
    }

    const entriesRes = await tx.query<{
      team_id: string;
      bank_id: string;
    }>(
      `SELECT team_id, organization_id AS bank_id
       FROM tournament_entries
       WHERE tournament_id = $1 AND status = 'APPROVED'`,
      [tournament.id]
    );

    if (entriesRes.rows.length === 0) {
      throw new HttpError("No approved participating teams in tournament", 400);
    }

    const teamToBank = new Map<string, string>();
    for (const entry of entriesRes.rows) {
      teamToBank.set(entry.team_id, entry.bank_id);
    }

    const placements: TournamentParticipantPlacement[] = [];
    const placedTeamIds = new Set<string>();

    const finalMatch = matchesRes.rows.find(
      (m) => m.stage === "FINAL" && m.status === "FINISHED"
    );
    const thirdPlaceMatch = matchesRes.rows.find(
      (m) => m.stage === "THIRD_PLACE" && m.status === "FINISHED"
    );
    const semifinalMatches = matchesRes.rows.filter(
      (m) => m.stage === "SEMIFINAL" && m.status === "FINISHED"
    );

    let championTeamId: string | null = null;

    if (finalMatch && finalMatch.winner_team_id) {
      const winnerId = finalMatch.winner_team_id;
      const runnerUpId =
        finalMatch.home_team_id === winnerId
          ? finalMatch.away_team_id
          : finalMatch.home_team_id;

      championTeamId = winnerId;

      if (teamToBank.has(winnerId)) {
        placements.push({
          teamId: winnerId,
          bankId: teamToBank.get(winnerId)!,
          placement: 1,
        });
        placedTeamIds.add(winnerId);
      }
      if (runnerUpId && teamToBank.has(runnerUpId)) {
        placements.push({
          teamId: runnerUpId,
          bankId: teamToBank.get(runnerUpId)!,
          placement: 2,
        });
        placedTeamIds.add(runnerUpId);
      }

      if (thirdPlaceMatch && thirdPlaceMatch.winner_team_id) {
        const thirdId = thirdPlaceMatch.winner_team_id;
        const fourthId =
          thirdPlaceMatch.home_team_id === thirdId
            ? thirdPlaceMatch.away_team_id
            : thirdPlaceMatch.home_team_id;
        if (teamToBank.has(thirdId) && !placedTeamIds.has(thirdId)) {
          placements.push({
            teamId: thirdId,
            bankId: teamToBank.get(thirdId)!,
            placement: 3,
          });
          placedTeamIds.add(thirdId);
        }
        if (fourthId && teamToBank.has(fourthId) && !placedTeamIds.has(fourthId)) {
          placements.push({
            teamId: fourthId,
            bankId: teamToBank.get(fourthId)!,
            placement: 4,
          });
          placedTeamIds.add(fourthId);
        }
      } else if (semifinalMatches.length > 0) {
        // Without a dedicated 3rd-place playoff match, semifinal losers tie fairly at 3rd place
        for (const sf of semifinalMatches) {
          const loserId =
            sf.home_team_id === sf.winner_team_id
              ? sf.away_team_id
              : sf.home_team_id;
          if (loserId && teamToBank.has(loserId) && !placedTeamIds.has(loserId)) {
            placements.push({
              teamId: loserId,
              bankId: teamToBank.get(loserId)!,
              placement: 3,
            });
            placedTeamIds.add(loserId);
          }
        }
      }
    } else if (tournament.format === "LEAGUE") {
      // Derive final placements from the league table (created automatically).
      const primaryGroupId = await ensureLeagueTableTx(tx, tournament.id);
      if (!primaryGroupId) {
        throw new HttpError("League tournament has no standings group", 400);
      }
      const standings = await syncGroupStandingsTx(tx, primaryGroupId);
      if (standings.length === 0 || standings.every((row) => row.played === 0)) {
        throw new HttpError(
          "Cannot complete tournament: no played match is in the standings table",
          409
        );
      }
      if (standings.some((s) => s.needsOrganizerTiebreak)) {
        throw new HttpError(
          "Resolve group tie-breakers before completing the tournament",
          409
        );
      }
      standings.forEach((row, index) => {
        if (index === 0) championTeamId = row.teamId;
        if (teamToBank.has(row.teamId)) {
          placements.push({
            teamId: row.teamId,
            bankId: teamToBank.get(row.teamId)!,
            placement: index + 1,
          });
          placedTeamIds.add(row.teamId);
        }
      });
    } else {
      throw new HttpError(
        "A confirmed FINAL match is required to complete this tournament",
        400
      );
    }

    // Remaining participating teams receive participant placement (>= 5)
    let nextParticipantPlacement = Math.max(5, placements.length + 1);
    for (const entry of entriesRes.rows) {
      if (placedTeamIds.has(entry.team_id)) continue;
      placements.push({
        teamId: entry.team_id,
        bankId: entry.bank_id,
        placement: nextParticipantPlacement,
      });
      placedTeamIds.add(entry.team_id);
      nextParticipantPlacement += 1;
    }

    const policy = resolveEffectiveTournamentPolicy(
      tournament.ranking_policy_json,
      tournament.scoring_mode,
      tournament.tier
    );
    const rawAwards = computeTournamentRankingAwards(placements, policy);
    const awards = tournament.is_rated
      ? rawAwards
      : rawAwards.map((a) => ({ ...a, pointsAwarded: 0 }));

    for (const award of awards) {
      await tx.query(
        `INSERT INTO ranking_awards (
           season_id, tournament_id, discipline_id, organization_id, team_id,
           placement, points_awarded, policy_snapshot_json, awarded_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (tournament_id, organization_id) DO NOTHING`,
        [
          tournament.season_id,
          tournament.id,
          tournament.discipline_id,
          award.organizationId,
          award.teamId,
          award.placement,
          award.pointsAwarded,
          JSON.stringify(award.policySnapshot),
          params.actor.id,
        ]
      );
    }

    let ratingLedgerApplied: {
      organizationId: string;
      ratingBefore: number;
      delta: number;
      ratingAfter: number;
    }[] = [];

    if (tournament.is_rated) {
      ratingLedgerApplied = await applyNonEloAwardsToRatingsTx(tx, {
        seasonId: tournament.season_id,
        disciplineId: tournament.discipline_id,
        tournamentId: tournament.id,
        tier: tournament.tier,
        countAsEvent: tournament.scoring_mode === "NON_ELO",
        awards: awards.map((a) => ({
          organizationId: a.organizationId,
          teamId: a.teamId,
          placement: a.placement,
          pointsAwarded: a.pointsAwarded,
          policySnapshot: a.policySnapshot,
        })),
      });
    }

    await tx.query(
      `UPDATE tournaments
       SET status = 'COMPLETED',
           champion_team_id = COALESCE($2, champion_team_id),
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [tournament.id, championTeamId]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_COMPLETED_AND_RANKED",
        entityType: "tournament",
        entityId: tournament.id,
        before: { status: tournament.status },
        after: {
          status: "COMPLETED",
          championTeamId,
          scoringMode: tournament.scoring_mode,
          tier: tournament.tier,
          isRated: tournament.is_rated,
          awardsCount: awards.length,
          nonEloRatingsUpdated: ratingLedgerApplied.length,
          policySnapshot: policy,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      tournamentId: tournament.id,
      championTeamId,
      awards,
      ratingLedgerApplied,
    };
  });
}

export async function updateManualTiebreakTx(params: {
  tournamentId: string;
  groupId: string;
  orderedTeamIds: string[];
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) throw new HttpError("Tournament not found", 404);
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      organizer_id: string | null;
      status: string;
      archived_at: string | null;
    }>(
      "SELECT organizer_id, status, archived_at FROM tournaments WHERE id = $1 FOR UPDATE",
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) throw new HttpError("Tournament not found", 404);
    if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
      throw new HttpError(
        "Cannot update tie-breakers for a closed tournament",
        409
      );
    }
    if (trn.archived_at !== null) {
      throw new HttpError(
        "Cannot update tie-breakers for an archived tournament until restored",
        409
      );
    }

    const groupRes = await tx.query<{ id: string }>(
      "SELECT id FROM tournament_groups WHERE id = $1 AND tournament_id = $2 LIMIT 1",
      [params.groupId, params.tournamentId]
    );
    if (groupRes.rows.length === 0) {
      throw new HttpError("Group does not belong to this tournament", 400);
    }

    for (let i = 0; i < params.orderedTeamIds.length; i += 1) {
      await tx.query(
        `UPDATE group_memberships
         SET manual_tiebreak_rank = $3, updated_at = NOW()
         WHERE group_id = $1 AND team_id = $2 AND tournament_id = $4`,
        [params.groupId, params.orderedTeamIds[i], i + 1, params.tournamentId]
      );
    }

    const updatedStandings = await syncGroupStandingsTx(tx, params.groupId);

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "GROUP_TIEBREAK_RESOLVED",
        entityType: "tournament_group",
        entityId: params.groupId,
        after: { orderedTeamIds: params.orderedTeamIds },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return updatedStandings;
  });
}

/**
 * Safely hard-deletes a clean DRAFT tournament ONLY when it has zero entries,
 * zero matches, zero ranking awards, is not archived, and is in UPCOMING/REGISTRATION_OPEN state.
 * Active, completed, or dependency-bearing tournaments are strictly blocked with a clear 409 explanation.
 */
export async function deleteDraftTournamentTx(params: {
  tournamentId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      name: string;
      slug: string;
      status: string;
      format: string;
      organizer_id: string | null;
      archived_at: string | null;
    }>(
      `SELECT id, name, slug, status, format, organizer_id, archived_at
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) {
      throw new HttpError("Tournament not found", 404);
    }

    if (trn.status === "COMPLETED") {
      throw new HttpError(
        "Completed tournaments preserve match history, final scores, and rankings and cannot be deleted. Use Archive instead.",
        409
      );
    }
    if (trn.archived_at !== null) {
      throw new HttpError(
        "Archived tournaments cannot be permanently deleted.",
        409
      );
    }
    if (trn.status !== "UPCOMING" && trn.status !== "REGISTRATION_OPEN") {
      throw new HttpError(
        `Only draft tournaments (UPCOMING or REGISTRATION_OPEN) without historical dependencies can be deleted (current status: ${trn.status}). Cancel or archive this tournament instead.`,
        409
      );
    }

    const depRes = await tx.query<{
      entries_count: string;
      matches_count: string;
      awards_count: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM tournament_entries WHERE tournament_id = $1) AS entries_count,
         (SELECT COUNT(*)::text FROM matches WHERE tournament_id = $1) AS matches_count,
         (SELECT COUNT(*)::text FROM ranking_awards WHERE tournament_id = $1) AS awards_count`,
      [trn.id]
    );
    const entriesCount = Number(depRes.rows[0]?.entries_count ?? 0);
    const matchesCount = Number(depRes.rows[0]?.matches_count ?? 0);
    const awardsCount = Number(depRes.rows[0]?.awards_count ?? 0);

    if (entriesCount > 0 || matchesCount > 0 || awardsCount > 0) {
      throw new HttpError(
        `Draft tournament cannot be deleted because it has existing records (${entriesCount} entries, ${matchesCount} matches, ${awardsCount} awards). Cancel or archive it instead.`,
        409
      );
    }

    const deleted = await tx.query<{ id: string }>(
      "DELETE FROM tournaments WHERE id = $1 RETURNING id",
      [trn.id]
    );
    if (deleted.rows.length === 0) {
      throw new HttpError("Tournament not found", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_DELETED",
        entityType: "tournament",
        entityId: trn.id,
        before: {
          name: trn.name,
          slug: trn.slug,
          status: trn.status,
          format: trn.format,
        },
        after: { deleted: true },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { deletedId: trn.id, name: trn.name };
  });
}

/**
 * Safely cancels, archives, or restores a tournament while preserving completed match
 * history, final scores, bank ranking awards, and append-only audit trails.
 */
export async function transitionTournamentLifecycleTx(params: {
  tournamentId: string;
  action: "CANCEL" | "ARCHIVE" | "RESTORE";
  reason?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      name: string;
      status: string;
      archived_at: string | null;
      archive_reason: string | null;
    }>(
      `SELECT id, name, status, archived_at, archive_reason
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) {
      throw new HttpError("Tournament not found", 404);
    }

    const cleanReason = params.reason?.trim() || null;

    if (params.action === "CANCEL") {
      if (trn.status === "COMPLETED") {
        throw new HttpError(
          "Completed tournaments preserve final scores and rankings and cannot be cancelled. Use Archive instead.",
          409
        );
      }
      if (trn.archived_at !== null) {
        throw new HttpError(
          "Restore the archived tournament before cancelling it.",
          409
        );
      }
      if (trn.status === "CANCELLED") {
        throw new HttpError("Tournament is already cancelled", 409);
      }

      await tx.query(
        `UPDATE tournaments
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE id = $1`,
        [trn.id]
      );

      // Cancel only unplayed matches; preserve any FINISHED match scores intact
      const cancelledMatchesRes = await tx.query<{ id: string }>(
        `UPDATE matches
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE tournament_id = $1 AND status IN ('SCHEDULED', 'POSTPONED')
         RETURNING id`,
        [trn.id]
      );

      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "TOURNAMENT_CANCELLED",
          entityType: "tournament",
          entityId: trn.id,
          before: { status: trn.status },
          after: {
            status: "CANCELLED",
            reason: cleanReason,
            cancelledUnplayedMatches: cancelledMatchesRes.rows.length,
          },
          ipAddress: params.ipAddress,
        },
        tx
      );

      return {
        id: trn.id,
        status: "CANCELLED",
        archivedAt: null as string | null,
        cancelledUnplayedMatches: cancelledMatchesRes.rows.length,
      };
    }

    if (params.action === "ARCHIVE") {
      if (trn.archived_at !== null) {
        throw new HttpError("Tournament is already archived", 409);
      }

      const archivedRes = await tx.query<{ archived_at: string }>(
        `UPDATE tournaments
         SET archived_at = NOW(),
             archived_by = $2,
             archive_reason = $3,
             updated_at = NOW()
         WHERE id = $1
         RETURNING archived_at`,
        [trn.id, params.actor.id, cleanReason]
      );

      const archivedAt = new Date(
        archivedRes.rows[0]!.archived_at
      ).toISOString();

      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "TOURNAMENT_ARCHIVED",
          entityType: "tournament",
          entityId: trn.id,
          before: { status: trn.status, archivedAt: null },
          after: {
            status: trn.status,
            archivedAt,
            reason: cleanReason,
          },
          ipAddress: params.ipAddress,
        },
        tx
      );

      return { id: trn.id, status: trn.status, archivedAt };
    }

    // RESTORE
    if (trn.archived_at === null) {
      throw new HttpError("Tournament is not archived", 409);
    }

    await tx.query(
      `UPDATE tournaments
       SET archived_at = NULL,
           archived_by = NULL,
           archive_reason = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [trn.id]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_RESTORED",
        entityType: "tournament",
        entityId: trn.id,
        before: {
          status: trn.status,
          archivedAt: trn.archived_at,
          reason: trn.archive_reason,
        },
        after: { status: trn.status, archivedAt: null },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { id: trn.id, status: trn.status, archivedAt: null as string | null };
  });
}

/**
 * Removes a team entry and its tournament-scoped roster/group assignment from a single
 * tournament WITHOUT deleting or altering the bank, global team, or global active squad.
 * Blocked if the tournament is closed/archived or if the team has non-cancelled matches,
 * recorded match events, or ranking awards in this tournament.
 */
export async function removeTeamFromTournamentTx(params: {
  tournamentId: string;
  entryId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const entryRes = await tx.query<{
      id: string;
      tournament_id: string;
      team_id: string;
      bank_id: string;
      status: string;
      tournament_status: string;
      tournament_archived_at: string | null;
    }>(
      `SELECT te.id, te.tournament_id, te.team_id, te.organization_id AS bank_id, te.status,
              t.status AS tournament_status, t.archived_at AS tournament_archived_at
       FROM tournament_entries te
       JOIN tournaments t ON t.id = te.tournament_id
       WHERE te.id = $1 AND te.tournament_id = $2
       FOR UPDATE OF te`,
      [params.entryId, params.tournamentId]
    );
    const entry = entryRes.rows[0];
    if (!entry) {
      throw new HttpError("Tournament entry not found", 404);
    }

    if (
      entry.tournament_status === "COMPLETED" ||
      entry.tournament_status === "CANCELLED" ||
      entry.tournament_archived_at !== null
    ) {
      throw new HttpError(
        "Cannot remove teams from a completed, cancelled, or archived tournament.",
        409
      );
    }

    const blockersRes = await tx.query<{
      active_matches: string;
      event_count: string;
      award_count: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM matches m
          WHERE m.tournament_id = $1
            AND m.status <> 'CANCELLED'
            AND (m.home_team_id = $2 OR m.away_team_id = $2)) AS active_matches,
         (SELECT COUNT(*)::text FROM match_events me
          JOIN matches m ON m.id = me.match_id
          WHERE m.tournament_id = $1 AND me.team_id = $2) AS event_count,
         (SELECT COUNT(*)::text FROM ranking_awards ra
          WHERE ra.tournament_id = $1 AND (ra.team_id = $2 OR ra.organization_id = $3)) AS award_count`,
      [params.tournamentId, entry.team_id, entry.bank_id]
    );
    const activeMatches = Number(blockersRes.rows[0]?.active_matches ?? 0);
    const eventCount = Number(blockersRes.rows[0]?.event_count ?? 0);
    const awardCount = Number(blockersRes.rows[0]?.award_count ?? 0);

    if (activeMatches > 0 || eventCount > 0 || awardCount > 0) {
      throw new HttpError(
        "Cannot remove team from tournament because it has scheduled, live, or finished matches or recorded historical results. Cancel unplayed matches first or preserve completed history.",
        409
      );
    }

    await tx.query(
      "DELETE FROM group_memberships WHERE tournament_id = $1 AND team_id = $2",
      [params.tournamentId, entry.team_id]
    );

    const removedRosterRes = await tx.query<{ id: string }>(
      `DELETE FROM team_rosters
       WHERE tournament_id = $1 AND team_id = $2
       RETURNING id`,
      [params.tournamentId, entry.team_id]
    );

    const deletedEntry = await tx.query<{ id: string }>(
      `DELETE FROM tournament_entries
       WHERE id = $1 AND tournament_id = $2
       RETURNING id`,
      [entry.id, params.tournamentId]
    );
    if (deletedEntry.rows.length === 0) {
      throw new HttpError("Tournament entry not found", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_TEAM_REMOVED",
        entityType: "tournament_entry",
        entityId: entry.id,
        before: {
          tournamentId: params.tournamentId,
          teamId: entry.team_id,
          bankId: entry.bank_id,
          status: entry.status,
          removedTournamentRosterRows: removedRosterRes.rows.length,
        },
        after: { removedFromTournament: true, globalTeamPreserved: true },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      removedEntryId: entry.id,
      teamId: entry.team_id,
      removedRosterCount: removedRosterRes.rows.length,
    };
  });
}

/**
 * Removes a single participant (player) from a team's tournament-scoped roster WITHOUT
 * deleting or altering the bank's global player record or active team squad.
 * Blocked when:
 *  - tournament is COMPLETED, CANCELLED, or archived
 *  - team already has LIVE or FINISHED matches (confirmed historical roster lock)
 *  - player already has recorded match_events in this tournament
 *  - removing the player would reduce the roster below tournament min_roster_size
 */
export async function removeParticipantFromTournamentTx(params: {
  tournamentId: string;
  entryId: string;
  playerId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const entryRes = await tx.query<{
      id: string;
      team_id: string;
      bank_id: string;
      status: string;
      tournament_status: string;
      tournament_archived_at: string | null;
      min_roster_size: number;
    }>(
      `SELECT te.id, te.team_id, te.organization_id AS bank_id, te.status,
              t.status AS tournament_status,
              t.archived_at AS tournament_archived_at,
              t.min_roster_size
       FROM tournament_entries te
       JOIN tournaments t ON t.id = te.tournament_id
       WHERE te.id = $1 AND te.tournament_id = $2
       FOR UPDATE OF te`,
      [params.entryId, params.tournamentId]
    );
    const entry = entryRes.rows[0];
    if (!entry) {
      throw new HttpError("Tournament entry not found", 404);
    }

    if (
      entry.tournament_status === "COMPLETED" ||
      entry.tournament_status === "CANCELLED" ||
      entry.tournament_archived_at !== null
    ) {
      throw new HttpError(
        "Historical rosters of completed, cancelled, or archived tournaments cannot be modified.",
        409
      );
    }
    if (entry.status === "REJECTED" || entry.status === "WITHDRAWN") {
      throw new HttpError(
        `Cannot modify roster of a ${entry.status} tournament entry.`,
        409
      );
    }

    // Confirmed historical roster lock: once team starts or completes any match in this tournament
    const lockedMatchesRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM matches
       WHERE tournament_id = $1
         AND status IN ('LIVE', 'FINISHED')
         AND (home_team_id = $2 OR away_team_id = $2)`,
      [params.tournamentId, entry.team_id]
    );
    if (Number(lockedMatchesRes.rows[0]?.cnt ?? 0) > 0) {
      throw new HttpError(
        "Cannot modify confirmed tournament roster after the team has started or completed matches.",
        409
      );
    }

    const playerEventsRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM match_events me
       JOIN matches m ON m.id = me.match_id
       WHERE m.tournament_id = $1 AND me.player_id = $2`,
      [params.tournamentId, params.playerId]
    );
    if (Number(playerEventsRes.rows[0]?.cnt ?? 0) > 0) {
      throw new HttpError(
        "Cannot remove participant who has recorded match events in this tournament.",
        409
      );
    }

    const rosterRowsRes = await tx.query<{ id: string; player_id: string }>(
      `SELECT id, player_id
       FROM team_rosters
       WHERE tournament_id = $1 AND team_id = $2 AND status = 'ACTIVE'`,
      [params.tournamentId, entry.team_id]
    );
    const targetRow = rosterRowsRes.rows.find(
      (r) => r.player_id === params.playerId
    );
    if (!targetRow) {
      throw new HttpError("Participant not found in tournament roster", 404);
    }

    const remainingCount = rosterRowsRes.rows.length - 1;
    if (remainingCount < entry.min_roster_size) {
      throw new HttpError(
        `Cannot remove participant: remaining roster (${remainingCount}) would fall below tournament minimum (${entry.min_roster_size}). Remove the entire team entry if it cannot meet minimum squad rules.`,
        409
      );
    }

    const deletedRow = await tx.query<{ id: string }>(
      `DELETE FROM team_rosters
       WHERE id = $1 AND tournament_id = $2 AND team_id = $3 AND player_id = $4
       RETURNING id`,
      [targetRow.id, params.tournamentId, entry.team_id, params.playerId]
    );
    if (deletedRow.rows.length === 0) {
      throw new HttpError("Participant not found in tournament roster", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_PARTICIPANT_REMOVED",
        entityType: "team_roster",
        entityId: targetRow.id,
        before: {
          tournamentId: params.tournamentId,
          entryId: entry.id,
          teamId: entry.team_id,
          playerId: params.playerId,
        },
        after: {
          removedFromTournamentRoster: true,
          remainingRosterCount: remainingCount,
          globalPlayerPreserved: true,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      removedPlayerId: params.playerId,
      remainingRosterCount: remainingCount,
    };
  });
}

/**
 * Completes an Academic Olympiad or Non-ELO placement-based competition without 1v1 matches.
 * Atomically records `competition_placements`, saves `ranking_awards`, adds Non-ELO tier
 * M-points to `organization_discipline_ratings` (starting at START_RATING = 1000 for new rows),
 * appends immutable `NON_ELO_TOURNAMENT` rows to `rating_ledger`, marks the competition COMPLETED,
 * and logs to `audit_logs`.
 */
export async function completeAcademicCompetitionTx(params: {
  tournamentId: string;
  placements: readonly {
    organizationId: string;
    teamId?: string | null;
    placement: number;
    score?: number | null;
  }[];
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.placements.length === 0) {
    throw new HttpError("At least one placement is required", 400);
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ id: string; organizer_id: string | null }>(
      "SELECT id, organizer_id FROM tournaments WHERE id = $1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      season_id: string;
      discipline_id: string;
      organizer_id: string | null;
      status: string;
      archived_at: string | null;
      scoring_mode: ScoringMode;
      tier: TournamentTier;
      is_rated: boolean;
      division: TournamentDivision;
      ranking_policy_json: Partial<RankingPolicy> | null;
    }>("SELECT * FROM tournaments WHERE id = $1 FOR UPDATE", [
      params.tournamentId,
    ]);
    const tournament = trnRes.rows[0];
    if (!tournament) {
      throw new HttpError("Tournament not found", 404);
    }
    if (tournament.status === "COMPLETED") {
      throw new HttpError("Competition is already officially completed", 409);
    }
    if (tournament.status === "CANCELLED") {
      throw new HttpError("Cancelled competition cannot be completed", 409);
    }
    if (tournament.archived_at !== null) {
      throw new HttpError(
        "Archived competition cannot be completed until restored",
        409
      );
    }
    if (tournament.scoring_mode !== "NON_ELO") {
      throw new HttpError(
        "Direct placement completion is only permitted for NON_ELO competitions",
        409
      );
    }

    const seasonCheck = await tx.query<{ is_active: boolean }>(
      "SELECT is_active FROM seasons WHERE id = $1 LIMIT 1",
      [tournament.season_id]
    );
    if (!seasonCheck.rows[0]?.is_active) {
      throw new HttpError(
        "Cannot complete a competition belonging to a closed historical season",
        409
      );
    }

    const existingMatchesRes = await tx.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM matches WHERE tournament_id = $1 AND status <> 'CANCELLED'",
      [tournament.id]
    );
    if (Number(existingMatchesRes.rows[0]?.cnt ?? 0) > 0) {
      throw new HttpError(
        "Competitions with scheduled or finished 1v1 matches must be finalized via match completion, not direct placement override",
        409
      );
    }

    // Deduplicate check on organizationId and placement rank
    const uniqueOrgIds = Array.from(
      new Set(params.placements.map((p) => p.organizationId))
    );
    if (uniqueOrgIds.length !== params.placements.length) {
      throw new HttpError(
        "Duplicate organization entries in placements payload are not allowed",
        400
      );
    }
    const uniquePlacements = new Set(params.placements.map((p) => p.placement));
    if (uniquePlacements.size !== params.placements.length) {
      throw new HttpError(
        "Duplicate placement ranks in placements payload are not allowed",
        400
      );
    }

    // Validate all referenced organizations exist and are verified
    const orgsRes = await tx.query<{ id: string; status: string; type: string }>(
      "SELECT id, status, type FROM organizations WHERE id = ANY($1::uuid[])",
      [uniqueOrgIds]
    );
    const orgMap = new Map(orgsRes.rows.map((o) => [o.id, o.status]));
    {
      const outOfDivision = orgsRes.rows.find(
        (o) => !divisionAcceptsOrganization(tournament.division, o.type)
      );
      if (outOfDivision) {
        throw new HttpError(
          "All placed organizations must belong to this competition's division",
          400
        );
      }
    }
    for (const orgId of uniqueOrgIds) {
      const status = orgMap.get(orgId);
      if (!status) {
        throw new HttpError(`Organization not found: ${orgId}`, 404);
      }
      if (status !== "VERIFIED") {
        throw new HttpError(
          `Organization must be verified to receive official placement: ${orgId}`,
          400
        );
      }
    }

    // Validate optional teamIds belong to their organization and discipline
    const teamPairs = params.placements.filter((p) => Boolean(p.teamId));
    if (teamPairs.length > 0) {
      const teamIds = teamPairs.map((p) => p.teamId!);
      const teamsRes = await tx.query<{
        id: string;
        organization_id: string;
        discipline_id: string;
        is_active: boolean;
      }>(
        "SELECT id, organization_id, discipline_id, is_active FROM teams WHERE id = ANY($1::uuid[])",
        [teamIds]
      );
      const teamMap = new Map(teamsRes.rows.map((t) => [t.id, t]));
      for (const pair of teamPairs) {
        const team = teamMap.get(pair.teamId!);
        if (!team || !team.is_active) {
          throw new HttpError(`Active team not found: ${pair.teamId}`, 404);
        }
        if (
          team.organization_id !== pair.organizationId ||
          team.discipline_id !== tournament.discipline_id
        ) {
          throw new HttpError(
            "Assigned team does not match organization or competition discipline",
            400
          );
        }
      }
    }

    const scoresByOrg = new Map<string, number | null>();
    let championTeamId: string | null = null;

    for (const item of params.placements) {
      const scoreVal = item.score ?? null;
      scoresByOrg.set(item.organizationId, scoreVal);
      if (item.placement === 1 && item.teamId) {
        championTeamId = item.teamId;
      }
      await tx.query(
        `INSERT INTO competition_placements (
           tournament_id, organization_id, team_id, placement, score
         )
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tournament_id, organization_id) DO UPDATE
           SET team_id = EXCLUDED.team_id,
               placement = EXCLUDED.placement,
               score = EXCLUDED.score`,
        [
          tournament.id,
          item.organizationId,
          item.teamId ?? null,
          item.placement,
          scoreVal,
        ]
      );
    }

    const policy = resolveEffectiveTournamentPolicy(
      tournament.ranking_policy_json,
      "NON_ELO",
      tournament.tier
    );
    const rawAwards = computeNonEloTournamentAwards(
      params.placements.map((p) => ({
        organizationId: p.organizationId,
        teamId: p.teamId ?? null,
        placement: p.placement,
      })),
      policy
    );
    const awards = tournament.is_rated
      ? rawAwards
      : rawAwards.map((a) => ({ ...a, pointsAwarded: 0 }));

    for (const award of awards) {
      await tx.query(
        `INSERT INTO ranking_awards (
           season_id, tournament_id, discipline_id, organization_id, team_id,
           placement, points_awarded, policy_snapshot_json, awarded_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (tournament_id, organization_id) DO NOTHING`,
        [
          tournament.season_id,
          tournament.id,
          tournament.discipline_id,
          award.organizationId,
          award.teamId,
          award.placement,
          award.pointsAwarded,
          JSON.stringify(award.policySnapshot),
          params.actor.id,
        ]
      );
    }

    let ratingLedgerApplied: {
      organizationId: string;
      ratingBefore: number;
      delta: number;
      ratingAfter: number;
    }[] = [];

    if (tournament.is_rated) {
      ratingLedgerApplied = await applyNonEloAwardsToRatingsTx(tx, {
        seasonId: tournament.season_id,
        disciplineId: tournament.discipline_id,
        tournamentId: tournament.id,
        tier: tournament.tier,
        awards,
        scoresByOrg,
      });
    }

    await tx.query(
      `UPDATE tournaments
       SET status = 'COMPLETED',
           scoring_mode = 'NON_ELO',
           ranking_policy_json = $2::jsonb,
           champion_team_id = COALESCE($3, champion_team_id),
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [tournament.id, JSON.stringify(policy), championTeamId]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "ACADEMIC_COMPETITION_COMPLETED",
        entityType: "tournament",
        entityId: tournament.id,
        before: { status: tournament.status },
        after: {
          status: "COMPLETED",
          tier: tournament.tier,
          isRated: tournament.is_rated,
          placementsCount: params.placements.length,
          awardsCount: awards.length,
          ratingsUpdated: ratingLedgerApplied.length,
          policySnapshot: policy,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      tournamentId: tournament.id,
      tier: tournament.tier,
      isRated: tournament.is_rated,
      placementsCount: params.placements.length,
      awards,
      ratingLedgerApplied,
    };
  });
}

/**
 * SUPER_ADMIN-only season close & soft 30% rating reset into the next season.
 * - Closes the target active season (`is_active = FALSE`) without modifying any historical
 *   ratings, awards, competition placements, or past ledger rows.
 * - Creates and activates the new season (`is_active = TRUE`).
 * - Compresses every `organization_discipline_ratings` row from the closing season via
 *   `resetRating` (15% of the points above 2000 burn; at or below 2000 unchanged).
 * - Resets `rated_events_count = 0`, `wins = 0`, `draws = 0`, `losses = 0` and sets
 *   `peak_rating_m = newResetRating` in the new season.
 * - Appends immutable `SEASON_RESET` rows to `rating_ledger` and writes `audit_logs`.
 */
export async function closeSeasonAndStartNextTx(params: {
  closingSeasonId: string;
  nextSeason: {
    name: string;
    slug?: string;
    year: number;
    startsAt: string;
    endsAt: string;
  };
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError(
      "Only a super administrator can close a season and execute rating reset",
      403
    );
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const closingRes = await tx.query<{
      id: string;
      name: string;
      slug: string;
      year: number;
      is_active: boolean;
    }>("SELECT id, name, slug, year, is_active FROM seasons WHERE id = $1 FOR UPDATE", [
      params.closingSeasonId,
    ]);
    const closingSeason = closingRes.rows[0];
    if (!closingSeason) {
      throw new HttpError("Season not found", 404);
    }
    if (!closingSeason.is_active) {
      throw new HttpError("Only the currently active season can be closed and reset", 409);
    }

    // Deactivate closing season first to satisfy seasons_single_active_idx,
    // and cancel any lingering PENDING challenges tied to the closing season
    await tx.query("UPDATE seasons SET is_active = FALSE WHERE id = $1", [
      closingSeason.id,
    ]);
    await tx.query(
      `UPDATE match_challenges
       SET status = 'CANCELLED', updated_at = NOW()
       WHERE season_id = $1 AND status = 'PENDING'`,
      [closingSeason.id]
    );

    let nextSlug =
      params.nextSeason.slug?.trim() ||
      slugify(params.nextSeason.name) ||
      `season-${params.nextSeason.year}`;
    const slugDup = await tx.query<{ id: string }>(
      "SELECT id FROM seasons WHERE slug = $1 LIMIT 1",
      [nextSlug]
    );
    if (slugDup.rows.length > 0) {
      nextSlug = `${nextSlug}-${Date.now().toString(36).slice(-4)}`;
    }

    const nextSeasonRes = await tx.query<{
      id: string;
      name: string;
      slug: string;
      year: number;
      starts_at: string;
      ends_at: string;
      is_active: boolean;
    }>(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       RETURNING id, name, slug, year, starts_at, ends_at, is_active`,
      [
        params.nextSeason.name,
        nextSlug,
        params.nextSeason.year,
        params.nextSeason.startsAt,
        params.nextSeason.endsAt,
      ]
    );
    const nextSeason = nextSeasonRes.rows[0]!;

    const oldRatingsRes = await tx.query<{
      organization_id: string;
      discipline_id: string;
      rating_m: number;
    }>(
      `SELECT organization_id, discipline_id, rating_m
       FROM organization_discipline_ratings
       WHERE season_id = $1
       ORDER BY organization_id ASC, discipline_id ASC`,
      [closingSeason.id]
    );

    const resets: {
      organizationId: string;
      disciplineId: string;
      ratingBefore: number;
      delta: number;
      ratingAfter: number;
    }[] = [];

    for (const row of oldRatingsRes.rows) {
      const oldRating = Number(row.rating_m);
      const reset = computeSeasonReset(oldRating);

      // New season starts with reset rating as peak_rating_m and zeroed event/W/D/L counters
      await tx.query(
        `INSERT INTO organization_discipline_ratings (
           season_id, organization_id, discipline_id,
           rating_m, peak_rating_m, rated_events_count, wins, draws, losses
         )
         VALUES ($1, $2, $3, $4, $4, 0, 0, 0, 0)
         ON CONFLICT (season_id, organization_id, discipline_id) DO NOTHING`,
        [nextSeason.id, row.organization_id, row.discipline_id, reset.ratingAfter]
      );

      await tx.query(
        `INSERT INTO rating_ledger (
           season_id, organization_id, discipline_id, source_type, source_id,
           rating_before, delta, rating_after, meta_json, created_at
         )
         VALUES ($1, $2, $3, 'SEASON_RESET', $4, $5, $6, $7, $8::jsonb, clock_timestamp())`,
        [
          nextSeason.id,
          row.organization_id,
          row.discipline_id,
          closingSeason.id,
          reset.ratingBefore,
          reset.delta,
          reset.ratingAfter,
          JSON.stringify({
            fromSeasonId: closingSeason.id,
            fromSeasonSlug: closingSeason.slug,
            toSeasonId: nextSeason.id,
            toSeasonSlug: nextSeason.slug,
            retentionFactor: 0.3,
          }),
        ]
      );

      resets.push({
        organizationId: row.organization_id,
        disciplineId: row.discipline_id,
        ratingBefore: reset.ratingBefore,
        delta: reset.delta,
        ratingAfter: reset.ratingAfter,
      });
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "SEASON_CLOSED_AND_RESET",
        entityType: "season",
        entityId: closingSeason.id,
        before: { id: closingSeason.id, slug: closingSeason.slug, isActive: true },
        after: {
          closedSeasonId: closingSeason.id,
          nextSeasonId: nextSeason.id,
          nextSeasonSlug: nextSeason.slug,
          resetRatingsCount: resets.length,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      closedSeason: {
        id: closingSeason.id,
        name: closingSeason.name,
        slug: closingSeason.slug,
        year: closingSeason.year,
      },
      nextSeason: {
        id: nextSeason.id,
        name: nextSeason.name,
        slug: nextSeason.slug,
        year: nextSeason.year,
        startsAt: new Date(nextSeason.starts_at).toISOString(),
        endsAt: new Date(nextSeason.ends_at).toISOString(),
        isActive: nextSeason.is_active,
      },
      resetCount: resets.length,
      resets,
    };
  });
}

function mapPgSecurityFunctionError(error: unknown): never {
  const pgErr = error as { code?: string; message?: string };
  const msg = pgErr?.message || "Database operation rejected";
  if (pgErr?.code === "P0002") {
    throw new HttpError(msg, 404);
  }
  if (pgErr?.code === "P0001") {
    throw new HttpError(msg, 409);
  }
  if (pgErr?.code === "22023") {
    throw new HttpError(msg, 400);
  }
  if (pgErr?.code === "42501") {
    throw new AuthorizationError(msg, 403);
  }
  throw error;
}

/**
 * Creates a university match challenge in an active SPORTS ELO discipline.
 * Only a verified organization's ORG_MANAGER can challenge another distinct verified organization.
 */
export async function createMatchChallengeTx(params: {
  disciplineId: string;
  challengerTeamId: string;
  opponentOrgId: string;
  isRated: boolean;
  proposedAt: string;
  venue?: string;
  note?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  const challengerOrgId = params.actor.organizationId ?? params.actor.bankId;
  if (params.actor.role !== "ORG_MANAGER" || !challengerOrgId) {
    throw new AuthorizationError(
      "Only a verified organization manager can issue match challenges",
      403
    );
  }
  if (params.actor.bankStatus !== "VERIFIED") {
    throw new AuthorizationError(
      "Only verified organizations can issue match challenges",
      403
    );
  }
  if (challengerOrgId === params.opponentOrgId) {
    throw new HttpError("Cannot challenge your own organization", 400);
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const seasonRes = await tx.query<{ id: string }>(
      "SELECT id FROM seasons WHERE is_active = TRUE LIMIT 1"
    );
    const activeSeason = seasonRes.rows[0];
    if (!activeSeason) {
      throw new HttpError("No active season found", 400);
    }

    const discRes = await tx.query<{
      id: string;
      category: string;
      default_scoring_mode: ScoringMode;
      is_active: boolean;
    }>(
      `SELECT id, category, default_scoring_mode, is_active
       FROM disciplines
       WHERE id = $1
       LIMIT 1`,
      [params.disciplineId]
    );
    const disc = discRes.rows[0];
    if (!disc) {
      throw new HttpError("Discipline not found", 404);
    }
    if (!disc.is_active || disc.category !== "SPORTS" || disc.default_scoring_mode !== "ELO") {
      throw new HttpError(
        "Match challenges are only available for active SPORTS ELO disciplines",
        400
      );
    }

    const oppOrgRes = await tx.query<{ id: string; status: string; type: string }>(
      "SELECT id, status, type FROM organizations WHERE id = $1 LIMIT 1",
      [params.opponentOrgId]
    );
    const oppOrg = oppOrgRes.rows[0];
    const challengerOrgRes = await tx.query<{ type: string }>(
      "SELECT type FROM organizations WHERE id = $1 LIMIT 1",
      [challengerOrgId]
    );
    if (!oppOrg) {
      throw new HttpError("Opponent organization not found", 404);
    }
    // Challenges stay inside the division (university vs university, company
    // vs company, school vs school).
    if (isCrossDivisionMatch(challengerOrgRes.rows[0]?.type ?? "", oppOrg.type)) {
      throw new HttpError(
        "Challenges are only allowed within your own division",
        400
      );
    }
    const challengeIsRated = params.isRated;
    if (oppOrg.status !== "VERIFIED") {
      throw new HttpError("Opponent organization must be verified", 400);
    }

    const teamRes = await tx.query<{
      id: string;
      organization_id: string;
      discipline_id: string;
      is_active: boolean;
    }>(
      `SELECT id, organization_id, discipline_id, is_active
       FROM teams
       WHERE id = $1
       LIMIT 1`,
      [params.challengerTeamId]
    );
    const team = teamRes.rows[0];
    if (!team || !team.is_active) {
      throw new HttpError("Challenger team not found or inactive", 404);
    }
    if (team.organization_id !== challengerOrgId) {
      throw new AuthorizationError(
        "Challenger team must belong to your organization",
        403
      );
    }
    if (team.discipline_id !== params.disciplineId) {
      throw new HttpError(
        "Challenger team does not match the selected discipline",
        400
      );
    }

    const cleanVenue = params.venue?.trim() || null;
    const cleanNote = params.note?.trim() || null;

    const inserted = await tx.query<{
      id: string;
      season_id: string;
      discipline_id: string;
      challenger_org_id: string;
      challenger_team_id: string;
      opponent_org_id: string;
      is_rated: boolean;
      proposed_at: string;
      venue: string | null;
      note: string | null;
      status: string;
      created_at: string;
    }>(
      `INSERT INTO match_challenges (
         season_id, discipline_id, challenger_org_id, challenger_team_id,
         opponent_org_id, is_rated, proposed_at, venue, note, status, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING', $10)
       RETURNING id, season_id, discipline_id, challenger_org_id, challenger_team_id,
                 opponent_org_id, is_rated, proposed_at, venue, note, status, created_at`,
      [
        activeSeason.id,
        params.disciplineId,
        challengerOrgId,
        params.challengerTeamId,
        params.opponentOrgId,
        challengeIsRated,
        params.proposedAt,
        cleanVenue,
        cleanNote,
        params.actor.id,
      ]
    );

    const created = inserted.rows[0]!;
    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "MATCH_CHALLENGE_CREATED",
        entityType: "match_challenge",
        entityId: created.id,
        after: {
          seasonId: created.season_id,
          disciplineId: created.discipline_id,
          challengerOrgId: created.challenger_org_id,
          challengerTeamId: created.challenger_team_id,
          opponentOrgId: created.opponent_org_id,
          isRated: created.is_rated,
          proposedAt: new Date(created.proposed_at).toISOString(),
          status: created.status,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      id: created.id,
      seasonId: created.season_id,
      disciplineId: created.discipline_id,
      challengerOrgId: created.challenger_org_id,
      challengerTeamId: created.challenger_team_id,
      opponentOrgId: created.opponent_org_id,
      isRated: created.is_rated,
      proposedAt: new Date(created.proposed_at).toISOString(),
      venue: created.venue,
      note: created.note,
      status: created.status,
      createdAt: new Date(created.created_at).toISOString(),
    };
  });
}

/**
 * Responds to a PENDING match challenge:
 *  - ACCEPT (opponent ORG_MANAGER or SUPER_ADMIN): atomically locks challenge row FOR UPDATE,
 *    verifies opponent team ownership/activity/discipline, creates a SCHEDULED standalone match
 *    via `bsl_accept_match_challenge`, and saves `resulting_match_id`.
 *  - DECLINE (opponent ORG_MANAGER or SUPER_ADMIN): marks DECLINED.
 *  - CANCEL (challenger ORG_MANAGER or SUPER_ADMIN): marks CANCELLED.
 */
export async function respondToMatchChallengeTx(params: {
  challengeId: string;
  action: "ACCEPT" | "DECLINE" | "CANCEL";
  opponentTeamId?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "ORG_MANAGER" && params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError(
      "Only an organization manager or super administrator can respond to match challenges",
      403
    );
  }
  const actorOrgId = params.actor.organizationId ?? params.actor.bankId;
  if (params.actor.role === "ORG_MANAGER") {
    if (!actorOrgId) {
      throw new AuthorizationError("No organization associated with user", 403);
    }
    if (params.actor.bankStatus !== "VERIFIED") {
      throw new AuthorizationError(
        "Organization profile must be verified first",
        403
      );
    }
  }

  return withTenantTransaction(params.actor, async (tx) => {
    if (params.action === "ACCEPT") {
      if (!params.opponentTeamId) {
        throw new HttpError("Opponent team ID is required to accept a challenge", 400);
      }

      let resultingMatchId: string;
      try {
        const res = await tx.query<{ match_id: string }>(
          "SELECT public.bsl_accept_match_challenge($1, $2) AS match_id",
          [params.challengeId, params.opponentTeamId]
        );
        resultingMatchId = res.rows[0]!.match_id;
      } catch (error) {
        mapPgSecurityFunctionError(error);
      }

      const detailsRes = await tx.query<{
        challenger_org_id: string;
        challenger_team_id: string;
        opponent_org_id: string;
        opponent_team_id: string;
        discipline_id: string;
        proposed_at: string;
        venue: string | null;
        is_rated: boolean;
      }>(
        `SELECT challenger_org_id, challenger_team_id, opponent_org_id,
                opponent_team_id, discipline_id, proposed_at, venue, is_rated
         FROM match_challenges
         WHERE id = $1`,
        [params.challengeId]
      );
      const details = detailsRes.rows[0]!;

      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "MATCH_CHALLENGE_ACCEPTED",
          entityType: "match_challenge",
          entityId: params.challengeId,
          before: { status: "PENDING" },
          after: {
            status: "ACCEPTED",
            opponentTeamId: params.opponentTeamId,
            resultingMatchId,
          },
          ipAddress: params.ipAddress,
        },
        tx
      );

      return {
        challengeId: params.challengeId,
        status: "ACCEPTED" as const,
        opponentTeamId: params.opponentTeamId,
        resultingMatchId,
        challengerOrgId: details.challenger_org_id,
        opponentOrgId: details.opponent_org_id,
        challengerTeamId: details.challenger_team_id,
        disciplineId: details.discipline_id,
        proposedAt: new Date(details.proposed_at).toISOString(),
        venue: details.venue,
        isRated: details.is_rated,
      };
    }

    const challengeRes = await tx.query<{
      id: string;
      challenger_org_id: string;
      opponent_org_id: string;
      status: string;
    }>(
      `SELECT id, challenger_org_id, opponent_org_id, status
       FROM match_challenges
       WHERE id = $1
       FOR UPDATE`,
      [params.challengeId]
    );
    const challenge = challengeRes.rows[0];
    if (!challenge) {
      throw new HttpError("Match challenge not found", 404);
    }
    if (challenge.status !== "PENDING") {
      throw new HttpError("Only pending challenges can be updated", 409);
    }

    if (params.action === "DECLINE") {
      if (
        params.actor.role === "ORG_MANAGER" &&
        actorOrgId !== challenge.opponent_org_id
      ) {
        throw new AuthorizationError(
          "Only the challenged organization can decline this challenge",
          403
        );
      }
      await tx.query(
        `UPDATE match_challenges
         SET status = 'DECLINED', responded_by = $2, updated_at = NOW()
         WHERE id = $1`,
        [challenge.id, params.actor.id]
      );
      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "MATCH_CHALLENGE_DECLINED",
          entityType: "match_challenge",
          entityId: challenge.id,
          before: { status: "PENDING" },
          after: { status: "DECLINED" },
          ipAddress: params.ipAddress,
        },
        tx
      );
      return {
        challengeId: challenge.id,
        status: "DECLINED" as const,
        opponentTeamId: null,
        resultingMatchId: null,
      };
    }

    // CANCEL
    if (
      params.actor.role === "ORG_MANAGER" &&
      actorOrgId !== challenge.challenger_org_id
    ) {
      throw new AuthorizationError(
        "Only the challenging organization can cancel this challenge",
        403
      );
    }
    await tx.query(
      `UPDATE match_challenges
       SET status = 'CANCELLED', responded_by = $2, updated_at = NOW()
       WHERE id = $1`,
      [challenge.id, params.actor.id]
    );
    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "MATCH_CHALLENGE_CANCELLED",
        entityType: "match_challenge",
        entityId: challenge.id,
        before: { status: "PENDING" },
        after: { status: "CANCELLED" },
        ipAddress: params.ipAddress,
      },
      tx
    );
    return {
      challengeId: challenge.id,
      status: "CANCELLED" as const,
      opponentTeamId: null,
      resultingMatchId: null,
    };
  });
}

/**
 * ORGANIZER / SUPER_ADMIN-only HEMIS student certificate verification toggle.
 * Uses `public.bsl_set_player_hemis_verification` so ORGANIZER never needs broad UPDATE rights on players.
 */
export async function verifyPlayerHemisTx(params: {
  playerId: string;
  verified: boolean;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "ORGANIZER" && params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError(
      "Only organizers or super administrators can verify HEMIS status",
      403
    );
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const beforeRes = await tx.query<{
      id: string;
      organization_id: string;
      hemis_student_id: string | null;
      hemis_certificate_url: string | null;
      hemis_verified_at: string | null;
    }>(
      `SELECT id, organization_id, hemis_student_id, hemis_certificate_url, hemis_verified_at
       FROM players
       WHERE id = $1
       LIMIT 1`,
      [params.playerId]
    );
    const before = beforeRes.rows[0];
    if (!before) {
      throw new HttpError("Player not found", 404);
    }

    if (params.actor.role === "ORGANIZER") {
      const entered = await tx.query(
        `SELECT 1
         FROM team_rosters tr
         JOIN tournaments trn ON trn.id = tr.tournament_id
         WHERE tr.player_id = $1 AND trn.organizer_id = $2
         LIMIT 1`,
        [params.playerId, params.actor.id]
      );
      if (entered.rows.length === 0) {
        throw new AuthorizationError(
          "An organizer can verify only players entered in their own tournaments",
          403
        );
      }
    }

    let verifiedAtRaw: string | null = null;
    try {
      const res = await tx.query<{ verified_at: string | null }>(
        "SELECT public.bsl_set_player_hemis_verification($1, $2) AS verified_at",
        [params.playerId, params.verified]
      );
      verifiedAtRaw = res.rows[0]?.verified_at ?? null;
    } catch (error) {
      mapPgSecurityFunctionError(error);
    }

    const hemisVerifiedAt = verifiedAtRaw
      ? new Date(verifiedAtRaw).toISOString()
      : null;

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: params.verified ? "PLAYER_HEMIS_VERIFIED" : "PLAYER_HEMIS_REVOKED",
        entityType: "player",
        entityId: params.playerId,
        before: {
          hemisStudentId: before.hemis_student_id,
          hemisCertificateUrl: before.hemis_certificate_url,
          hemisVerifiedAt: before.hemis_verified_at
            ? new Date(before.hemis_verified_at).toISOString()
            : null,
        },
        after: {
          verified: params.verified,
          hemisVerifiedAt,
          hemisVerifiedBy: params.verified ? params.actor.id : null,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      playerId: params.playerId,
      verified: params.verified,
      hemisVerifiedAt,
      hemisVerifiedBy: params.verified ? params.actor.id : null,
    };
  });
}

/**
 * Registers a player in an organization's active team squad with optional HEMIS fields.
 */
export async function createPlayerTx(params: {
  teamId: string;
  fullName: string;
  position: string;
  jerseyNumber?: number | null;
  birthYear?: number | null;
  isCaptain?: boolean;
  hemisStudentId?: string | null;
  hemisCertificateUrl?: string | null;
  /** School players: the pupil's class (required for SCHOOL organizations). */
  schoolClass?: string | null;
  /** School players: the manager confirms the school holds the parents' consent. */
  guardianConsent?: boolean;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "ORG_MANAGER" && params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError(
      "Only organization managers or super administrators can register players",
      403
    );
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const teamRes = await tx.query<{
      id: string;
      organization_id: string;
      org_type: OrganizationType;
    }>(
      `SELECT t.id, t.organization_id, o.type AS org_type
       FROM teams t
       JOIN organizations o ON o.id = t.organization_id
       WHERE t.id = $1 AND t.is_active = TRUE
       LIMIT 1`,
      [params.teamId]
    );
    const team = teamRes.rows[0];
    if (!team) throw new HttpError("Team not found", 404);

    assertBankScope(params.actor, team.organization_id);

    // Pupils: full name + class only, and only with the parents' consent
    // confirmed by the school. No birth year, no HEMIS.
    const isSchool = team.org_type === "SCHOOL";
    if (isSchool) {
      if (!params.schoolClass) {
        throw new HttpError("Class is required for a school player", 400);
      }
      if (params.guardianConsent !== true) {
        throw new HttpError(
          "Confirm that the school holds the parents' consent for this pupil",
          400
        );
      }
    }

    const inserted = await tx.query<{
      id: string;
      full_name: string;
      position: string;
      jersey_number: number | null;
      hemis_student_id: string | null;
      hemis_certificate_url: string | null;
      hemis_verified_at: string | null;
    }>(
      `INSERT INTO players (
         organization_id, primary_team_id, full_name, position, jersey_number, birth_year,
         hemis_student_id, hemis_certificate_url,
         school_class, guardian_consent_confirmed_at, guardian_consent_confirmed_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
               CASE WHEN $10::boolean THEN NOW() ELSE NULL END,
               CASE WHEN $10::boolean THEN $11::uuid ELSE NULL END)
       RETURNING id, full_name, position, jersey_number,
                 hemis_student_id, hemis_certificate_url, hemis_verified_at`,
      [
        team.organization_id,
        team.id,
        params.fullName,
        params.position,
        params.jerseyNumber ?? null,
        isSchool ? null : (params.birthYear ?? null),
        isSchool ? null : (params.hemisStudentId ?? null),
        isSchool ? null : (params.hemisCertificateUrl ?? null),
        isSchool ? params.schoolClass : null,
        isSchool,
        params.actor.id,
      ]
    );
    const p = inserted.rows[0]!;

    await tx.query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
       VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
      [team.id, p.id, p.jersey_number, p.position, params.isCaptain ?? false]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "PLAYER_REGISTERED",
        entityType: "player",
        entityId: p.id,
        after: {
          teamId: team.id,
          organizationId: team.organization_id,
          fullName: p.full_name,
          hasHemisId: Boolean(p.hemis_student_id),
          hasHemisCertificate: Boolean(p.hemis_certificate_url),
          ...(isSchool ? { guardianConsentConfirmed: true } : {}),
        },
        ipAddress: params.ipAddress,
      },
      tx
    );
    return p;
  });
}

/**
 * Updates a player's active profile & HEMIS data.
 * Whenever `hemisStudentId` or `hemisCertificateUrl` changes from its stored value,
 * `hemis_verified_at` and `hemis_verified_by` are automatically reset to NULL.
 */
export async function updatePlayerTx(params: {
  playerId: string;
  fullName?: string;
  position?: string;
  jerseyNumber?: number | null;
  birthYear?: number | null;
  hemisStudentId?: string | null;
  hemisCertificateUrl?: string | null;
  schoolClass?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  if (params.actor.role !== "ORG_MANAGER" && params.actor.role !== "SUPER_ADMIN") {
    throw new AuthorizationError(
      "Only organization managers or super administrators can update players",
      403
    );
  }
  if (
    params.fullName === undefined &&
    params.position === undefined &&
    params.jerseyNumber === undefined &&
    params.birthYear === undefined &&
    params.hemisStudentId === undefined &&
    params.hemisCertificateUrl === undefined &&
    params.schoolClass === undefined
  ) {
    throw new HttpError("At least one field must be provided for update", 400);
  }

  return withTenantTransaction(params.actor, async (tx) => {
    const currentRes = await tx.query<{
      id: string;
      organization_id: string;
      primary_team_id: string | null;
      full_name: string;
      position: string;
      jersey_number: number | null;
      birth_year: number | null;
      hemis_student_id: string | null;
      hemis_certificate_url: string | null;
      hemis_verified_at: string | null;
      hemis_verified_by: string | null;
      is_active: boolean;
      school_class: string | null;
      org_type: OrganizationType;
    }>(
      `SELECT p.id, p.organization_id, p.primary_team_id, p.full_name, p.position,
              p.jersey_number, p.birth_year, p.hemis_student_id, p.hemis_certificate_url,
              p.hemis_verified_at, p.hemis_verified_by, p.is_active, p.school_class,
              o.type AS org_type
       FROM players p
       JOIN organizations o ON o.id = p.organization_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [params.playerId]
    );

    const before = currentRes.rows[0];
    if (!before || !before.is_active) {
      throw new HttpError("Player not found", 404);
    }

    assertBankScope(params.actor, before.organization_id);

    const nextFullName = params.fullName ?? before.full_name;
    const nextPosition = params.position ?? before.position;
    const nextJerseyNumber =
      params.jerseyNumber !== undefined
        ? params.jerseyNumber
        : before.jersey_number;
    // Pupils keep only full name + class: birth year and HEMIS stay empty.
    const isSchool = before.org_type === "SCHOOL";
    const nextBirthYear = isSchool
      ? null
      : params.birthYear !== undefined
        ? params.birthYear
        : before.birth_year;
    const nextHemisStudentId = isSchool
      ? null
      : params.hemisStudentId !== undefined
        ? params.hemisStudentId
        : before.hemis_student_id;
    const nextHemisCertificateUrl = isSchool
      ? null
      : params.hemisCertificateUrl !== undefined
        ? params.hemisCertificateUrl
        : before.hemis_certificate_url;
    const nextSchoolClass = isSchool
      ? (params.schoolClass ?? before.school_class)
      : null;

    const identityChanged =
      nextFullName !== before.full_name || nextBirthYear !== before.birth_year;

    if (identityChanged) {
      const lockedRosterRes = await tx.query<{ id: string }>(
        `SELECT tr.id
         FROM team_rosters tr
         JOIN tournament_entries te
           ON te.tournament_id = tr.tournament_id AND te.team_id = tr.team_id
         JOIN tournaments t ON t.id = tr.tournament_id
         WHERE tr.player_id = $1
           AND tr.status = 'ACTIVE'
           AND te.status = 'APPROVED'
           AND t.status IN ('ACTIVE', 'COMPLETED')
         LIMIT 1`,
        [params.playerId]
      );
      if (lockedRosterRes.rows.length > 0) {
        throw new HttpError(
          "Cannot alter full name or birth year of a player locked in an active or completed tournament roster",
          409
        );
      }
    }

    const hemisChanged =
      identityChanged ||
      nextHemisStudentId !== before.hemis_student_id ||
      nextHemisCertificateUrl !== before.hemis_certificate_url;

    const res = await tx.query<{
      id: string;
      full_name: string;
      position: string;
      jersey_number: number | null;
      birth_year: number | null;
      hemis_student_id: string | null;
      hemis_certificate_url: string | null;
      hemis_verified_at: string | null;
      hemis_verified_by: string | null;
    }>(
      `UPDATE players
       SET full_name = $2,
           position = $3,
           jersey_number = $4,
           birth_year = $5,
           hemis_student_id = $6,
           hemis_certificate_url = $7,
           hemis_verified_at = CASE WHEN $8::boolean THEN NULL ELSE hemis_verified_at END,
           hemis_verified_by = CASE WHEN $8::boolean THEN NULL ELSE hemis_verified_by END,
           school_class = $9,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, full_name, position, jersey_number, birth_year,
                 hemis_student_id, hemis_certificate_url, hemis_verified_at, hemis_verified_by`,
      [
        params.playerId,
        nextFullName,
        nextPosition,
        nextJerseyNumber,
        nextBirthYear,
        nextHemisStudentId,
        nextHemisCertificateUrl,
        hemisChanged,
        nextSchoolClass,
      ]
    );

    await tx.query(
      `UPDATE team_rosters
       SET position = $2, jersey_number = $3
       WHERE player_id = $1 AND tournament_id IS NULL AND status = 'ACTIVE'`,
      [params.playerId, nextPosition, nextJerseyNumber]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "PLAYER_UPDATED",
        entityType: "player",
        entityId: params.playerId,
        before: {
          fullName: before.full_name,
          position: before.position,
          jerseyNumber: before.jersey_number,
          birthYear: before.birth_year,
          hemisStudentId: before.hemis_student_id,
          hemisCertificateUrl: before.hemis_certificate_url,
          hemisVerifiedAt: before.hemis_verified_at,
        },
        after: {
          fullName: nextFullName,
          position: nextPosition,
          jerseyNumber: nextJerseyNumber,
          birthYear: nextBirthYear,
          hemisStudentId: nextHemisStudentId,
          hemisCertificateUrl: nextHemisCertificateUrl,
          hemisVerificationReset: hemisChanged && Boolean(before.hemis_verified_at),
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return res.rows[0]!;
  });
}

/**
 * Submits (or re-submits after withdrawal) a team's application to a tournament.
 * Enforces: open registration, roster size, organization scope, division
 * (UNIVERSITY / CORPORATE / OPEN), discipline match and player ownership.
 *
 * Concurrency: serialized per tournament with a transaction-scoped advisory lock.
 * A row lock (`FOR UPDATE`) cannot be used: under RLS an ORG_MANAGER has no UPDATE
 * policy on `tournaments` (or on approved entries), so a locking read silently
 * returns zero rows and the request failed with a false "Tournament not found".
 */
export async function submitTournamentEntryTx(params: {
  tournamentId: string;
  teamId: string;
  playerIds: string[];
  actor: SessionUser;
  /** The organization confirmed player consent (see applyTournamentSchema). Recorded in the audit log. */
  playersConsent?: boolean;
  ipAddress?: string | null;
}) {
  const uniquePlayerIds = Array.from(new Set(params.playerIds));

  return withTenantTransaction(params.actor, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `tournament-entry:${params.tournamentId}`,
    ]);

    const trnRes = await tx.query<{
      id: string;
      discipline_id: string;
      status: string;
      archived_at: string | null;
      min_roster_size: number;
      max_roster_size: number;
      division: TournamentDivision;
    }>(
      `SELECT id, discipline_id, status, archived_at, min_roster_size, max_roster_size, division
       FROM tournaments WHERE id = $1`,
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) throw new HttpError("Tournament not found", 404);
    if (trn.archived_at !== null || trn.status !== "REGISTRATION_OPEN") {
      throw new HttpError("Registration is not open for this tournament", 409);
    }
    if (
      uniquePlayerIds.length < trn.min_roster_size ||
      uniquePlayerIds.length > trn.max_roster_size
    ) {
      throw new HttpError(
        `Tournament roster must include between ${trn.min_roster_size} and ${trn.max_roster_size} players`,
        400
      );
    }

    const teamRes = await tx.query<{
      id: string;
      organization_id: string;
      discipline_id: string;
      org_type: string;
    }>(
      `SELECT t.id, t.organization_id, t.discipline_id, o.type AS org_type
       FROM teams t
       JOIN organizations o ON o.id = t.organization_id
       WHERE t.id = $1 AND t.is_active = TRUE
       LIMIT 1`,
      [params.teamId]
    );
    const team = teamRes.rows[0];
    if (!team) throw new HttpError("Team not found", 404);

    assertBankScope(params.actor, team.organization_id);

    if (!divisionAcceptsOrganization(trn.division, team.org_type)) {
      throw new HttpError(
        "This tournament is for a different division (universities or companies only)",
        403
      );
    }
    if (team.discipline_id !== trn.discipline_id) {
      throw new HttpError("Team discipline does not match tournament discipline", 400);
    }

    const playersRes = await tx.query<{
      id: string;
      jersey_number: number | null;
      position: string;
    }>(
      `SELECT id, jersey_number, position
       FROM players
       WHERE organization_id = $1 AND is_active = TRUE AND id = ANY($2::uuid[])`,
      [team.organization_id, uniquePlayerIds]
    );
    if (playersRes.rows.length !== uniquePlayerIds.length) {
      throw new HttpError(
        "All submitted roster players must belong to your verified organization",
        403
      );
    }

    const existingRes = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM tournament_entries
       WHERE tournament_id = $1 AND team_id = $2`,
      [params.tournamentId, team.id]
    );
    const existing = existingRes.rows[0];
    let entryRow: { id: string; status: string };

    if (existing) {
      if (existing.status !== "WITHDRAWN") {
        throw new HttpError("This team already has an application for this tournament", 409);
      }
      // Replace the withdrawn roster snapshot BEFORE WITHDRAWN -> PENDING
      // (strictly enforced by RLS bsl_entry_is_unapproved_open).
      await tx.query(
        `DELETE FROM team_rosters WHERE team_id = $1 AND tournament_id = $2`,
        [team.id, params.tournamentId]
      );
      const reactivated = await tx.query<{ id: string; status: string }>(
        `UPDATE tournament_entries
         SET status = 'PENDING',
             submitted_by = $2,
             review_notes = NULL,
             reviewed_by = NULL,
             reviewed_at = NULL,
             updated_at = NOW()
         WHERE id = $1 AND status = 'WITHDRAWN'
         RETURNING id, status`,
        [existing.id, params.actor.id]
      );
      if (reactivated.rows.length === 0) {
        throw new HttpError("This team already has an application for this tournament", 409);
      }
      entryRow = reactivated.rows[0]!;
    } else {
      const inserted = await tx.query<{ id: string; status: string }>(
        `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
         VALUES ($1, $2, $3, $4, 'PENDING')
         RETURNING id, status`,
        [params.tournamentId, team.id, team.organization_id, params.actor.id]
      );
      entryRow = inserted.rows[0]!;
    }

    // Freeze the historical tournament roster snapshot separately from the active roster
    for (const p of playersRes.rows) {
      await tx.query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
         ON CONFLICT DO NOTHING`,
        [team.id, p.id, params.tournamentId, p.jersey_number, p.position]
      );
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: existing ? "TOURNAMENT_ENTRY_RESUBMITTED" : "TOURNAMENT_ENTRY_SUBMITTED",
        entityType: "tournament_entry",
        entityId: entryRow.id,
        after: {
          tournamentId: params.tournamentId,
          teamId: team.id,
          organizationId: team.organization_id,
          rosterSize: playersRes.rows.length,
          playersConsentConfirmed: params.playersConsent === true,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return entryRow;
  });
}
