import {
  query,
  withTenantTransaction,
  type TenantActor,
} from "@/lib/db/client";
import {
  computeGroupStandings,
  type GroupMatchInput,
  type GroupTeamInput,
} from "@/lib/domain/tournament-engine";
import {
  aggregateBankRankings,
  normalizeRankingPolicy,
} from "@/lib/domain/ranking-engine";
import {
  computeOrganizationOverall,
  getDisciplineActivityThreshold,
  getMarraRankTier,
  isDisciplineActiveForOverall,
  type CategoryScoreBreakdown,
  type DisciplineActivityInput,
  type OverallSeasonContext,
} from "@/lib/domain/overall-ranking-engine";
import { cachedPublicRead } from "@/lib/db/public-cache";
import { matchPhotosBlockedSql } from "@/lib/db/match-photos";
import { HttpError } from "@/lib/http";
import { getServerLocale } from "@/i18n/server";
import type {
  BankRankingRow,
  BankRecord,
  BankStatus,
  DisciplineCategory,
  DisciplineRecord,
  EntryStatus,
  MarraRankTier,
  MatchChallengeRecord,
  MatchChallengeStatus,
  MatchEventType,
  MatchStage,
  MatchStatus,
  MatchSummary,
  MatchType,
  OrganizationType,
  PlayerPosition,
  RankingPolicy,
  RatingLedgerSourceType,
  RoleCode,
  ScoringMode,
  StandingRow,
  TournamentFormat,
  TournamentStatus,
  TournamentDivision,
  TournamentTier,
  CorporateKind,
} from "@/types/domain";


/**
 * Organization and team names have an optional Uzbek variant (`name_uz`,
 * `short_name_uz`). Public queries call this once and wrap each name column
 * with the returned function, so Uzbek pages show the Uzbek name when one is
 * set and the canonical (Russian or English) name otherwise. Outside a request
 * (scripts, tests) the locale falls back to Russian.
 */
async function localizedNameColumns(): Promise<(column: string) => string> {
  let uz = false;
  try {
    uz = (await getServerLocale()) === "uz";
  } catch {
    uz = false;
  }
  return (column) =>
    uz ? `COALESCE(NULLIF(${column}_uz, ''), ${column})` : column;
}

export interface PublicBankListItem extends BankRecord {
  teamsCount: number;
  tournamentsCount: number;
  totalRankingPoints: number;
  sports: string[];
  organizationType: OrganizationType;
}

export interface TournamentListItem {
  id: string;
  seasonId: string;
  seasonName: string;
  seasonSlug: string;
  sportId: string;
  sportSlug: string;
  sportNameRu: string;
  sportNameUz: string;
  disciplineCategory: DisciplineCategory;
  scoringMode: ScoringMode;
  tier: TournamentTier;
  isRated: boolean;
  division: TournamentDivision;
  organizerId: string | null;
  organizerName: string | null;
  name: string;
  slug: string;
  descriptionRu: string;
  descriptionUz: string;
  rulesRu: string;
  rulesUz: string;
  format: TournamentFormat;
  status: TournamentStatus;
  maxTeams: number;
  minRosterSize: number;
  maxRosterSize: number;
  startsAt: string | null;
  endsAt: string | null;
  approvedTeamsCount: number;
  entriesCount: number;
  matchesCount: number;
  awardsCount: number;
  canDeleteDraft: boolean;
  championTeamId: string | null;
  championTeamName: string | null;
  championBankName: string | null;
  rankingPolicy: RankingPolicy;
  completedAt: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
}

export interface GroupWithStandings {
  id: string;
  code: string;
  name: string;
  advancingCount: number;
  displayOrder: number;
  standings: StandingRow[];
  hasUnresolvedTie: boolean;
}

export interface SeasonRecord {
  id: string;
  name: string;
  slug: string;
  year: number;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

export interface SportRecord {
  id: string;
  slug: string;
  nameRu: string;
  nameUz: string;
  isActive: boolean;
  rulesSummaryRu: string;
  rulesSummaryUz: string;
}

export interface VenueRecord {
  id: string;
  name: string;
  city: string;
  address: string;
  surfaceType: string;
  capacity: number | null;
}

async function loadSeasons(): Promise<SeasonRecord[]> {
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    year: number;
    starts_at: string;
    ends_at: string;
    is_active: boolean;
  }>(
    `SELECT id, name, slug, year, starts_at, ends_at, is_active
     FROM seasons
     ORDER BY is_active DESC, year DESC, starts_at DESC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    year: r.year,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    isActive: r.is_active,
  }));
}

async function loadSports(onlyActive = false): Promise<SportRecord[]> {
  const res = await query<{
    id: string;
    slug: string;
    name_ru: string;
    name_uz: string;
    is_active: boolean;
    rules_summary_ru: string;
    rules_summary_uz: string;
  }>(
    `SELECT id, slug, name_ru, name_uz, is_active, rules_summary_ru, rules_summary_uz
     FROM disciplines
     ${onlyActive ? "WHERE is_active = TRUE" : ""}
     ORDER BY is_active DESC, slug ASC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    nameRu: r.name_ru,
    nameUz: r.name_uz,
    isActive: r.is_active,
    rulesSummaryRu: r.rules_summary_ru,
    rulesSummaryUz: r.rules_summary_uz,
  }));
}

export async function listVenues(): Promise<VenueRecord[]> {
  const res = await query<{
    id: string;
    name: string;
    city: string;
    address: string;
    surface_type: string;
    capacity: number | null;
  }>(
    `SELECT id, name, city, address, surface_type, capacity
     FROM venues
     ORDER BY city ASC, name ASC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    address: r.address,
    surfaceType: r.surface_type,
    capacity: r.capacity,
  }));
}

function escapeSqlLikePattern(raw: string): string {
  return raw.slice(0, 100).replace(/[\\%_]/g, "\\$&");
}

async function loadPublicBanks(search?: string): Promise<PublicBankListItem[]> {
  const L = await localizedNameColumns();
  const params: unknown[] = [];
  let searchClause = "";
  if (search && search.trim().length > 0) {
    const escaped = escapeSqlLikePattern(search.trim().toLowerCase());
    params.push(`%${escaped}%`);
    searchClause = `AND (LOWER(b.name) LIKE $1 ESCAPE '\\' OR LOWER(COALESCE(b.name_uz, '')) LIKE $1 ESCAPE '\\' OR LOWER(b.short_name) LIKE $1 ESCAPE '\\' OR LOWER(b.city) LIKE $1 ESCAPE '\\')`;
  }

  const res = await query<{
    id: string;
    name: string;
    short_name: string;
    slug: string;
    license_number: string | null;
    city: string;
    website_url: string | null;
    logo_url: string | null;
    description_ru: string;
    description_uz: string;
    status: BankStatus;
    verified_at: string | null;
    created_at: string;
    teams_count: string;
    tournaments_count: string;
    total_points: string;
    sport_slugs: string | null;
    type: OrganizationType;
  }>(
    `SELECT
       b.id, ${L("b.name")} AS name, ${L("b.short_name")} AS short_name, b.slug, b.type, b.license_number, b.city,
       b.website_url, b.logo_url, b.description_ru, b.description_uz,
       b.status, b.verified_at, b.created_at,
       (SELECT COUNT(*)::text FROM teams t WHERE t.organization_id = b.id AND t.is_active = TRUE) AS teams_count,
       (SELECT COUNT(DISTINCT te.tournament_id)::text FROM tournament_entries te WHERE te.organization_id = b.id AND te.status = 'APPROVED') AS tournaments_count,
       (SELECT COALESCE(SUM(ra.points_awarded), 0)::text FROM ranking_awards ra WHERE ra.organization_id = b.id) AS total_points,
       (SELECT STRING_AGG(DISTINCT sp.slug, ',') FROM teams t JOIN disciplines sp ON sp.id = t.discipline_id WHERE t.organization_id = b.id AND t.is_active = TRUE) AS sport_slugs
     FROM organizations b
     WHERE b.status = 'VERIFIED'
       ${searchClause}
     ORDER BY COALESCE((SELECT SUM(ra.points_awarded) FROM ranking_awards ra WHERE ra.organization_id = b.id), 0) DESC, b.name ASC
     LIMIT 200`,
    params
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    shortName: r.short_name,
    slug: r.slug,
    licenseNumber: r.license_number,
    city: r.city,
    websiteUrl: r.website_url,
    logoUrl: r.logo_url,
    descriptionRu: r.description_ru,
    descriptionUz: r.description_uz,
    status: r.status,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString(),
    teamsCount: Number(r.teams_count),
    tournamentsCount: Number(r.tournaments_count),
    totalRankingPoints: Number(r.total_points),
    sports: r.sport_slugs ? r.sport_slugs.split(",").filter(Boolean) : [],
    organizationType: r.type,
  }));
}

export async function getPublicBankBySlug(slug: string) {
  const L = await localizedNameColumns();
  const bankRes = await query<{
    id: string;
    name: string;
    short_name: string;
    slug: string;
    license_number: string | null;
    city: string;
    website_url: string | null;
    logo_url: string | null;
    description_ru: string;
    description_uz: string;
    status: BankStatus;
    verified_at: string | null;
    created_at: string;
  }>(
    `SELECT id, ${L("name")} AS name, ${L("short_name")} AS short_name, slug, license_number, city, website_url, logo_url,
            description_ru, description_uz, status, verified_at, created_at
     FROM organizations
     WHERE slug = $1 AND status = 'VERIFIED'
     LIMIT 1`,
    [slug]
  );

  const row = bankRes.rows[0];
  if (!row) return null;

  const [teamsRes, awardsRes] = await Promise.all([
    query<{
      id: string;
      name: string;
      short_code: string;
      sport_slug: string;
      sport_name_ru: string;
      sport_name_uz: string;
      players_count: string;
    }>(
      `SELECT t.id, ${L("t.name")} AS name, t.short_code,
              sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
              (SELECT COUNT(*)::text FROM team_rosters tr WHERE tr.team_id = t.id AND tr.tournament_id IS NULL AND tr.status = 'ACTIVE') AS players_count
       FROM teams t
       JOIN disciplines sp ON sp.id = t.discipline_id
       WHERE t.organization_id = $1 AND t.is_active = TRUE
       ORDER BY t.created_at ASC`,
      [row.id]
    ),
    query<{
      id: string;
      tournament_id: string;
      tournament_name: string;
      season_name: string;
      sport_name_ru: string;
      sport_name_uz: string;
      team_name: string | null;
      placement: number;
      points_awarded: number;
      awarded_at: string;
    }>(
      `SELECT ra.id, ra.tournament_id, trn.name AS tournament_name,
              sea.name AS season_name, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
              ${L("tm.name")} AS team_name, ra.placement, ra.points_awarded, ra.awarded_at
       FROM ranking_awards ra
       JOIN tournaments trn ON trn.id = ra.tournament_id
       JOIN seasons sea ON sea.id = ra.season_id
       JOIN disciplines sp ON sp.id = ra.discipline_id
       LEFT JOIN teams tm ON tm.id = ra.team_id
       WHERE ra.organization_id = $1
       ORDER BY ra.awarded_at DESC`,
      [row.id]
    ),
  ]);

  const totalRankingPoints = awardsRes.rows.reduce(
    (sum, a) => sum + Number(a.points_awarded),
    0
  );

  return {
    bank: {
      id: row.id,
      name: row.name,
      shortName: row.short_name,
      slug: row.slug,
      licenseNumber: row.license_number,
      city: row.city,
      websiteUrl: row.website_url,
      logoUrl: row.logo_url,
      descriptionRu: row.description_ru,
      descriptionUz: row.description_uz,
      status: row.status,
      verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    },
    totalRankingPoints,
    teams: teamsRes.rows.map((t) => ({
      id: t.id,
      name: t.name,
      shortCode: t.short_code,
      sportSlug: t.sport_slug,
      sportNameRu: t.sport_name_ru,
      sportNameUz: t.sport_name_uz,
      playersCount: Number(t.players_count),
    })),
    awards: awardsRes.rows.map((a) => ({
      id: a.id,
      tournamentId: a.tournament_id,
      tournamentName: a.tournament_name,
      seasonName: a.season_name,
      sportNameRu: a.sport_name_ru,
      sportNameUz: a.sport_name_uz,
      teamName: a.team_name,
      placement: a.placement,
      pointsAwarded: a.points_awarded,
      awardedAt: new Date(a.awarded_at).toISOString(),
    })),
  };
}

async function loadTournaments(filters?: {
  sportSlug?: string;
  status?: string;
  seasonSlug?: string;
  includeArchived?: boolean;
  actor?: TenantActor | null;
}): Promise<TournamentListItem[]> {
  const L = await localizedNameColumns();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!filters?.includeArchived) {
    conditions.push(`t.archived_at IS NULL`);
  }
  if (filters?.sportSlug && filters.sportSlug !== "all") {
    params.push(filters.sportSlug);
    conditions.push(`sp.slug = $${params.length}`);
  }
  if (filters?.status && filters.status !== "all") {
    params.push(filters.status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (filters?.seasonSlug && filters.seasonSlug !== "all") {
    params.push(filters.seasonSlug);
    conditions.push(`sea.slug = $${params.length}`);
  }

  const whereSql =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await query<{
    id: string;
    season_id: string;
    season_name: string;
    season_slug: string;
    sport_id: string;
    sport_slug: string;
    sport_name_ru: string;
    sport_name_uz: string;
    discipline_category: DisciplineCategory;
    scoring_mode: ScoringMode;
    tier: TournamentTier;
    is_rated: boolean;
    division: TournamentDivision;
    organizer_id: string | null;
    organizer_name: string | null;
    name: string;
    slug: string;
    description_ru: string;
    description_uz: string;
    rules_ru: string;
    rules_uz: string;
    format: TournamentFormat;
    status: TournamentStatus;
    max_teams: number;
    min_roster_size: number;
    max_roster_size: number;
    starts_at: string | null;
    ends_at: string | null;
    approved_teams_count: string;
    entries_count: string;
    matches_count: string;
    awards_count: string;
    champion_team_id: string | null;
    champion_team_name: string | null;
    champion_bank_name: string | null;
    ranking_policy_json: Partial<RankingPolicy> | null;
    completed_at: string | null;
    archived_at: string | null;
    archive_reason: string | null;
  }>(
    `SELECT
       t.id, t.season_id, sea.name AS season_name, sea.slug AS season_slug,
       t.discipline_id AS sport_id, sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
       sp.category AS discipline_category, t.scoring_mode, t.tier, t.is_rated, t.division,
       t.organizer_id, public.bsl_get_public_staff_name(t.organizer_id) AS organizer_name,
       t.name, t.slug, t.description_ru, t.description_uz, t.rules_ru, t.rules_uz,
       t.format, t.status, t.max_teams, t.min_roster_size, t.max_roster_size,
       t.starts_at, t.ends_at, t.ranking_policy_json, t.completed_at,
       t.archived_at, t.archive_reason,
       t.champion_team_id, ${L("ct.name")} AS champion_team_name, ${L("cb.name")} AS champion_bank_name,
       (SELECT COUNT(*)::text FROM tournament_entries te WHERE te.tournament_id = t.id AND te.status = 'APPROVED') AS approved_teams_count,
       (SELECT COUNT(*)::text FROM tournament_entries te WHERE te.tournament_id = t.id) AS entries_count,
       (SELECT COUNT(*)::text FROM matches m WHERE m.tournament_id = t.id) AS matches_count,
       (SELECT COUNT(*)::text FROM ranking_awards ra WHERE ra.tournament_id = t.id) AS awards_count
     FROM tournaments t
     JOIN seasons sea ON sea.id = t.season_id
     JOIN disciplines sp ON sp.id = t.discipline_id
     LEFT JOIN teams ct ON ct.id = t.champion_team_id
     LEFT JOIN organizations cb ON cb.id = ct.organization_id
     ${whereSql}
     ORDER BY
       CASE WHEN t.archived_at IS NOT NULL THEN 1 ELSE 0 END ASC,
       CASE t.status
         WHEN 'ACTIVE' THEN 1
         WHEN 'REGISTRATION_OPEN' THEN 2
         WHEN 'UPCOMING' THEN 3
         WHEN 'REGISTRATION_CLOSED' THEN 4
         WHEN 'COMPLETED' THEN 5
         ELSE 6
       END,
       t.starts_at DESC NULLS LAST,
       t.created_at DESC`,
    params
  );

  return res.rows.map((r) => {
    const approvedTeamsCount = Number(r.approved_teams_count);
    const totalEntriesCount = Number(r.entries_count);
    const matchesCount = Number(r.matches_count);
    const awardsCount = Number(r.awards_count);
    const archivedAt = r.archived_at ? new Date(r.archived_at).toISOString() : null;
    const canManageTournament =
      filters?.actor?.role === "SUPER_ADMIN" ||
      (filters?.actor?.role === "ORGANIZER" &&
        Boolean(filters.actor.id) &&
        r.organizer_id === filters.actor.id);
    const entriesCount = canManageTournament
      ? totalEntriesCount
      : approvedTeamsCount;
    const canDeleteDraft =
      canManageTournament &&
      archivedAt === null &&
      (r.status === "UPCOMING" || r.status === "REGISTRATION_OPEN") &&
      totalEntriesCount === 0 &&
      matchesCount === 0 &&
      awardsCount === 0;

    return {
      id: r.id,
      seasonId: r.season_id,
      seasonName: r.season_name,
      seasonSlug: r.season_slug,
      sportId: r.sport_id,
      sportSlug: r.sport_slug,
      sportNameRu: r.sport_name_ru,
      sportNameUz: r.sport_name_uz,
      disciplineCategory: r.discipline_category,
      scoringMode: r.scoring_mode,
      tier: r.tier,
      isRated: r.is_rated,
      division: r.division,
      organizerId: r.organizer_id,
      organizerName: r.organizer_name,
      name: r.name,
      slug: r.slug,
      descriptionRu: r.description_ru,
      descriptionUz: r.description_uz,
      rulesRu: r.rules_ru,
      rulesUz: r.rules_uz,
      format: r.format,
      status: r.status,
      maxTeams: r.max_teams,
      minRosterSize: r.min_roster_size,
      maxRosterSize: r.max_roster_size,
      startsAt: r.starts_at ? new Date(r.starts_at).toISOString() : null,
      endsAt: r.ends_at ? new Date(r.ends_at).toISOString() : null,
      approvedTeamsCount: Number(r.approved_teams_count),
      entriesCount,
      matchesCount,
      awardsCount,
      canDeleteDraft,
      championTeamId: r.champion_team_id,
      championTeamName: r.champion_team_name,
      championBankName: r.champion_bank_name,
      rankingPolicy: normalizeRankingPolicy(r.ranking_policy_json),
      completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
      archivedAt,
      archiveReason: r.archive_reason,
    };
  });
}

async function loadTournamentDetail(
  idOrSlug: string,
  actor: TenantActor | null = null
) {
  const L = await localizedNameColumns();
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      idOrSlug
    );

  return withTenantTransaction(actor, async (tx) => {
    const trnRes = await tx.query<{
      id: string;
      season_id: string;
      season_name: string;
      season_slug: string;
      sport_id: string;
      sport_slug: string;
      sport_name_ru: string;
      sport_name_uz: string;
      discipline_category: DisciplineCategory;
      scoring_mode: ScoringMode;
      tier: TournamentTier;
      is_rated: boolean;
      division: TournamentDivision;
      sponsor_name: string | null;
      sponsor_url: string | null;
      sponsor_logo_url: string | null;
      organizer_id: string | null;
      organizer_name: string | null;
      name: string;
      slug: string;
      description_ru: string;
      description_uz: string;
      rules_ru: string;
      rules_uz: string;
      format: TournamentFormat;
      status: TournamentStatus;
      max_teams: number;
      min_roster_size: number;
      max_roster_size: number;
      starts_at: string | null;
      ends_at: string | null;
      ranking_policy_json: Partial<RankingPolicy> | null;
      champion_team_id: string | null;
      champion_team_name: string | null;
      champion_bank_name: string | null;
      champion_bank_slug: string | null;
      completed_at: string | null;
      archived_at: string | null;
      archive_reason: string | null;
    }>(
      `SELECT
         t.id, t.season_id, sea.name AS season_name, sea.slug AS season_slug,
         t.discipline_id AS sport_id, sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
         sp.category AS discipline_category, t.scoring_mode, t.tier, t.is_rated, t.division,
         t.sponsor_name, t.sponsor_url, t.sponsor_logo_url,
         t.organizer_id, public.bsl_get_public_staff_name(t.organizer_id) AS organizer_name,
         t.name, t.slug, t.description_ru, t.description_uz, t.rules_ru, t.rules_uz,
         t.format, t.status, t.max_teams, t.min_roster_size, t.max_roster_size,
         t.starts_at, t.ends_at, t.ranking_policy_json, t.completed_at,
         t.archived_at, t.archive_reason,
         t.champion_team_id, ${L("ct.name")} AS champion_team_name,
         ${L("cb.name")} AS champion_bank_name, cb.slug AS champion_bank_slug
       FROM tournaments t
       JOIN seasons sea ON sea.id = t.season_id
       JOIN disciplines sp ON sp.id = t.discipline_id
       LEFT JOIN teams ct ON ct.id = t.champion_team_id
       LEFT JOIN organizations cb ON cb.id = ct.organization_id
       WHERE ${isUuid ? "t.id = $1" : "t.slug = $1"}
       LIMIT 1`,
      [idOrSlug]
    );

    const row = trnRes.rows[0];
    if (!row) return null;

    const actorRole = actor?.role ?? "GUEST";
    const isAssignedOrganizer =
      actorRole === "ORGANIZER" &&
      Boolean(actor?.id) &&
      row.organizer_id === actor?.id;
    const actorOrgId = actor?.organizationId ?? actor?.bankId ?? "";

    const entriesRes = await tx.query<{
      id: string;
      team_id: string;
      team_name: string;
      short_code: string;
      bank_id: string;
      bank_name: string;
      bank_short_name: string;
      bank_slug: string;
      status: EntryStatus;
      roster_count: string;
      created_at: string;
    }>(
      `SELECT te.id, te.team_id, ${L("tm.name")} AS team_name, tm.short_code,
              te.organization_id AS bank_id, ${L("b.name")} AS bank_name, ${L("b.short_name")} AS bank_short_name, b.slug AS bank_slug,
              te.status, te.created_at,
              (SELECT COUNT(*)::text FROM team_rosters tr WHERE tr.team_id = te.team_id AND tr.tournament_id = te.tournament_id AND tr.status = 'ACTIVE') AS roster_count
       FROM tournament_entries te
       JOIN teams tm ON tm.id = te.team_id
       JOIN organizations b ON b.id = te.organization_id
       WHERE te.tournament_id = $1
         AND (
           te.status = 'APPROVED'
           OR $2 = 'SUPER_ADMIN'
           OR $3 = TRUE
           OR ($2 = 'ORG_MANAGER' AND $4 <> '' AND te.organization_id::text = $4)
         )
       ORDER BY te.created_at ASC`,
      [row.id, actorRole, isAssignedOrganizer, actorOrgId]
    );
    const groupsRes = await tx.query<{
      id: string;
      code: string;
      name: string;
      advancing_count: number;
      display_order: number;
    }>(
      `SELECT id, code, name, advancing_count, display_order
       FROM tournament_groups
       WHERE tournament_id = $1
       ORDER BY display_order ASC, code ASC`,
      [row.id]
    );
    const membershipsRes = await tx.query<{
      group_id: string;
      team_id: string;
      team_name: string;
      short_code: string;
      bank_id: string;
      bank_name: string;
      bank_slug: string;
      manual_tiebreak_rank: number | null;
    }>(
      `SELECT gm.group_id, gm.team_id, ${L("tm.name")} AS team_name, tm.short_code,
              b.id AS bank_id, ${L("b.name")} AS bank_name, b.slug AS bank_slug,
              gm.manual_tiebreak_rank
       FROM group_memberships gm
       JOIN teams tm ON tm.id = gm.team_id
       JOIN organizations b ON b.id = tm.organization_id
       WHERE gm.tournament_id = $1`,
      [row.id]
    );
    const matchesRes = await tx.query<{
      id: string;
      tournament_id: string;
      group_id: string | null;
      group_code: string | null;
      group_name: string | null;
      stage: MatchStage;
      round_name: string;
      match_number: number;
      bracket_slot: string | null;
      home_team_id: string | null;
      home_team_name: string | null;
      home_team_code: string | null;
      home_bank_slug: string | null;
      away_team_id: string | null;
      away_team_name: string | null;
      away_team_code: string | null;
      away_bank_slug: string | null;
      home_placeholder: string | null;
      away_placeholder: string | null;
      venue_id: string | null;
      venue_name: string | null;
      venue_city: string | null;
      referee_name: string | null;
      scheduled_at: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      home_penalties: number | null;
      away_penalties: number | null;
      winner_team_id: string | null;
      next_match_id: string | null;
      next_match_slot: "HOME" | "AWAY" | null;
      loser_next_match_id: string | null;
      loser_next_match_slot: "HOME" | "AWAY" | null;
      result_confirmed_at: string | null;
    }>(
      `SELECT
         m.id, m.tournament_id, m.group_id, tg.code AS group_code, tg.name AS group_name,
         m.stage, m.round_name, m.match_number, m.bracket_slot,
         m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code, hb.slug AS home_bank_slug,
         m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code, ab.slug AS away_bank_slug,
         m.home_placeholder, m.away_placeholder,
         m.venue_id, v.name AS venue_name, v.city AS venue_city,
         m.scheduled_at, m.status, m.home_score, m.away_score,
         m.home_penalties, m.away_penalties, m.winner_team_id,
         m.next_match_id, m.next_match_slot, m.loser_next_match_id, m.loser_next_match_slot,
         m.result_confirmed_at, m.referee_name
       FROM matches m
       LEFT JOIN tournament_groups tg ON tg.id = m.group_id
       LEFT JOIN teams ht ON ht.id = m.home_team_id
       LEFT JOIN organizations hb ON hb.id = ht.organization_id
       LEFT JOIN teams at ON at.id = m.away_team_id
       LEFT JOIN organizations ab ON ab.id = at.organization_id
       LEFT JOIN venues v ON v.id = m.venue_id
       WHERE m.tournament_id = $1
       ORDER BY
         CASE m.stage
           WHEN 'QUALIFICATION' THEN 0
           WHEN 'GROUP' THEN 1
           WHEN 'PLAY_IN' THEN 2
           WHEN 'ROUND_OF_64' THEN 3
           WHEN 'ROUND_OF_32' THEN 4
           WHEN 'ROUND_OF_16' THEN 5
           WHEN 'QUARTERFINAL' THEN 6
           WHEN 'SEMIFINAL' THEN 7
           WHEN 'THIRD_PLACE' THEN 8
           WHEN 'FINAL' THEN 9
         END,
         m.match_number ASC,
         m.scheduled_at ASC NULLS LAST`,
      [row.id]
    );
    const awardsRes = await tx.query<{
      bank_id: string;
      bank_name: string;
      bank_short_name: string;
      bank_slug: string;
      org_type: OrganizationType;
      bank_logo_url: string | null;
      team_name: string | null;
      placement: number;
      points_awarded: number;
    }>(
      `SELECT ra.organization_id AS bank_id, ${L("b.name")} AS bank_name, ${L("b.short_name")} AS bank_short_name,
              b.slug AS bank_slug, b.type AS org_type, b.logo_url AS bank_logo_url,
              ${L("tm.name")} AS team_name, ra.placement, ra.points_awarded
       FROM ranking_awards ra
       JOIN organizations b ON b.id = ra.organization_id
       LEFT JOIN teams tm ON tm.id = ra.team_id
       WHERE ra.tournament_id = $1
       ORDER BY ra.placement ASC, b.name ASC`,
      [row.id]
    );

    const placementsRes = await tx.query<{
      id: string;
      organization_id: string;
      organization_name: string;
      organization_short_name: string;
      organization_slug: string;
      organization_type: OrganizationType;
      organization_logo_url: string | null;
      team_id: string | null;
      team_name: string | null;
      placement: number;
      score: string | number | null;
      points_awarded: number | null;
    }>(
      `SELECT cp.id,
              cp.organization_id,
              ${L("o.name")} AS organization_name,
              ${L("o.short_name")} AS organization_short_name,
              o.slug AS organization_slug,
              o.type AS organization_type,
              o.logo_url AS organization_logo_url,
              cp.team_id,
              ${L("tm.name")} AS team_name,
              cp.placement,
              cp.score,
              ra.points_awarded
       FROM competition_placements cp
       JOIN organizations o ON o.id = cp.organization_id
       LEFT JOIN teams tm ON tm.id = cp.team_id
       LEFT JOIN ranking_awards ra
         ON ra.tournament_id = cp.tournament_id
        AND ra.organization_id = cp.organization_id
       WHERE cp.tournament_id = $1
       ORDER BY cp.placement ASC, cp.score DESC NULLS LAST, o.name ASC`,
      [row.id]
    );

    const teamPlayers: Record<
      string,
      {
        id: string;
        fullName: string;
        jerseyNumber: number | null;
        position: string;
        hemisStudentId: string | null;
        hemisCertificateUrl: string | null;
        hemisVerifiedAt: string | null;
      }[]
    > = {};
    if (actorRole === "SUPER_ADMIN" || isAssignedOrganizer) {
      const rosterRes = await tx.query<{
        team_id: string;
        player_id: string;
        full_name: string;
        jersey_number: number | null;
        position: string;
        hemis_student_id: string | null;
        hemis_certificate_url: string | null;
        hemis_verified_at: string | null;
      }>(
        `SELECT tr.team_id, p.id AS player_id, p.full_name,
                COALESCE(tr.jersey_number, p.jersey_number) AS jersey_number,
                COALESCE(tr.position, p.position) AS position,
                p.hemis_student_id, p.hemis_certificate_url, p.hemis_verified_at
         FROM team_rosters tr
         JOIN players p ON p.id = tr.player_id
         WHERE tr.tournament_id = $1 AND tr.status = 'ACTIVE'
         ORDER BY COALESCE(tr.jersey_number, p.jersey_number) ASC NULLS LAST, p.full_name ASC`,
        [row.id]
      );
      for (const r of rosterRes.rows) {
        if (!teamPlayers[r.team_id]) teamPlayers[r.team_id] = [];
        teamPlayers[r.team_id]!.push({
          id: r.player_id,
          fullName: r.full_name,
          jerseyNumber: r.jersey_number,
          position: r.position,
          hemisStudentId: r.hemis_student_id,
          hemisCertificateUrl: r.hemis_certificate_url,
          hemisVerifiedAt: r.hemis_verified_at
            ? new Date(r.hemis_verified_at).toISOString()
            : null,
        });
      }
    }

    const matches: MatchSummary[] = matchesRes.rows.map((m) => ({
      id: m.id,
      tournamentId: m.tournament_id,
      tournamentName: row.name,
      tournamentSlug: row.slug,
      groupId: m.group_id,
      groupCode: m.group_code,
      groupName: m.group_name,
      stage: m.stage,
      roundName: m.round_name,
      matchNumber: m.match_number,
      bracketSlot: m.bracket_slot,
      homeTeamId: m.home_team_id,
      homeTeamName: m.home_team_name,
      homeTeamCode: m.home_team_code,
      homeBankSlug: m.home_bank_slug,
      awayTeamId: m.away_team_id,
      awayTeamName: m.away_team_name,
      awayTeamCode: m.away_team_code,
      awayBankSlug: m.away_bank_slug,
      homePlaceholder: m.home_placeholder,
      awayPlaceholder: m.away_placeholder,
      venueId: m.venue_id,
      venueName: m.venue_name,
      venueCity: m.venue_city,
      refereeName: m.referee_name,
      scheduledAt: m.scheduled_at ? new Date(m.scheduled_at).toISOString() : null,
      status: m.status,
      homeScore: m.home_score,
      awayScore: m.away_score,
      homePenalties: m.home_penalties,
      awayPenalties: m.away_penalties,
      winnerTeamId: m.winner_team_id,
      nextMatchId: m.next_match_id,
      nextMatchSlot: m.next_match_slot,
      loserNextMatchId: m.loser_next_match_id,
      loserNextMatchSlot: m.loser_next_match_slot,
      resultConfirmedAt: m.result_confirmed_at
        ? new Date(m.result_confirmed_at).toISOString()
        : null,
    }));

    // Compute live authoritative standings per group via pure Tournament Engine
    const groups: GroupWithStandings[] = groupsRes.rows.map((g) => {
      const groupTeams: GroupTeamInput[] = membershipsRes.rows
        .filter((gm) => gm.group_id === g.id)
        .map((gm) => ({
          teamId: gm.team_id,
          teamName: gm.team_name,
          shortCode: gm.short_code,
          bankId: gm.bank_id,
          bankName: gm.bank_name,
          bankSlug: gm.bank_slug,
          manualTiebreakRank: gm.manual_tiebreak_rank,
        }));

      const groupMatches: GroupMatchInput[] = matches
        .filter((m) => m.stage === "GROUP" && m.groupId === g.id)
        .map((m) => ({
          id: m.id,
          homeTeamId: m.homeTeamId,
          awayTeamId: m.awayTeamId,
          status: m.status,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          resultConfirmedAt: m.resultConfirmedAt,
        }));

      const standings = computeGroupStandings(groupTeams, groupMatches);
      return {
        id: g.id,
        code: g.code,
        name: g.name,
        advancingCount: g.advancing_count,
        displayOrder: g.display_order,
        standings,
        hasUnresolvedTie: standings.some((s) => s.needsOrganizerTiebreak),
      };
    });

    return {
      tournament: {
        id: row.id,
        seasonId: row.season_id,
        seasonName: row.season_name,
        seasonSlug: row.season_slug,
        sportId: row.sport_id,
        sportSlug: row.sport_slug,
        sportNameRu: row.sport_name_ru,
        sportNameUz: row.sport_name_uz,
        disciplineCategory: row.discipline_category,
        scoringMode: row.scoring_mode,
        tier: row.tier,
        isRated: row.is_rated,
        division: row.division,
        sponsorName: row.sponsor_name,
        sponsorUrl: row.sponsor_url,
        sponsorLogoUrl: row.sponsor_logo_url,
        organizerId: row.organizer_id,
        organizerName: row.organizer_name,
        name: row.name,
        slug: row.slug,
        descriptionRu: row.description_ru,
        descriptionUz: row.description_uz,
        rulesRu: row.rules_ru,
        rulesUz: row.rules_uz,
        format: row.format,
        status: row.status,
        maxTeams: row.max_teams,
        minRosterSize: row.min_roster_size,
        maxRosterSize: row.max_roster_size,
        startsAt: row.starts_at ? new Date(row.starts_at).toISOString() : null,
        endsAt: row.ends_at ? new Date(row.ends_at).toISOString() : null,
        approvedTeamsCount: entriesRes.rows.filter((e) => e.status === "APPROVED")
          .length,
        entriesCount: entriesRes.rows.length,
        matchesCount: matches.length,
        awardsCount: awardsRes.rows.length,
        canDeleteDraft:
          !row.archived_at &&
          (row.status === "UPCOMING" || row.status === "REGISTRATION_OPEN") &&
          entriesRes.rows.length === 0 &&
          matches.length === 0 &&
          awardsRes.rows.length === 0 &&
          placementsRes.rows.length === 0,
        championTeamId: row.champion_team_id,
        championTeamName: row.champion_team_name,
        championBankName: row.champion_bank_name,
        championBankSlug: row.champion_bank_slug,
        rankingPolicy: normalizeRankingPolicy(row.ranking_policy_json),
        completedAt: row.completed_at
          ? new Date(row.completed_at).toISOString()
          : null,
        archivedAt: row.archived_at
          ? new Date(row.archived_at).toISOString()
          : null,
        archiveReason: row.archive_reason,
      },
      entries: entriesRes.rows.map((e) => ({
        id: e.id,
        teamId: e.team_id,
        teamName: e.team_name,
        shortCode: e.short_code,
        bankId: e.bank_id,
        bankName: e.bank_name,
        bankShortName: e.bank_short_name,
        bankSlug: e.bank_slug,
        status: e.status,
        rosterCount: Number(e.roster_count),
        createdAt: new Date(e.created_at).toISOString(),
      })),
      groups,
      matches,
      knockoutMatches: matches.filter((m) => m.stage !== "GROUP"),
      awards: awardsRes.rows.map((a) => ({
        bankId: a.bank_id,
        bankName: a.bank_name,
        bankShortName: a.bank_short_name,
        bankSlug: a.bank_slug,
        organizationType: a.org_type,
        bankLogoUrl: a.bank_logo_url,
        teamName: a.team_name,
        placement: a.placement,
        pointsAwarded: a.points_awarded,
      })),
      placements: placementsRes.rows.map((p) => ({
        id: p.id,
        organizationId: p.organization_id,
        organizationName: p.organization_name,
        organizationShortName: p.organization_short_name,
        organizationSlug: p.organization_slug,
        organizationType: p.organization_type,
        organizationLogoUrl: p.organization_logo_url,
        teamId: p.team_id,
        teamName: p.team_name,
        placement: Number(p.placement),
        score:
          p.score !== null && p.score !== undefined ? Number(p.score) : null,
        pointsAwarded:
          p.points_awarded !== null && p.points_awarded !== undefined
            ? Number(p.points_awarded)
            : null,
      })),
      teamPlayers,
    };
  });
}

async function loadMatchDetail(matchId: string) {
  const L = await localizedNameColumns();
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      matchId
    );
  if (!isUuid) return null;

  return withTenantTransaction(null, async (tx) => {
    const matchRes = await tx.query<{
      id: string;
      tournament_id: string;
      tournament_name: string;
      tournament_slug: string;
      sport_name_ru: string;
      sport_name_uz: string;
      group_id: string | null;
      group_code: string | null;
      group_name: string | null;
      stage: MatchStage;
      round_name: string;
      match_number: number;
      bracket_slot: string | null;
      home_team_id: string | null;
      home_team_name: string | null;
      home_team_code: string | null;
      home_bank_name: string | null;
      home_bank_slug: string | null;
      away_team_id: string | null;
      away_team_name: string | null;
      away_team_code: string | null;
      away_bank_name: string | null;
      away_bank_slug: string | null;
      home_placeholder: string | null;
      away_placeholder: string | null;
      venue_id: string | null;
      venue_name: string | null;
      venue_city: string | null;
      venue_address: string | null;
      scheduled_at: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      home_penalties: number | null;
      away_penalties: number | null;
      winner_team_id: string | null;
      result_confirmed_at: string | null;
      confirmed_by_name: string | null;
      disputed_at: string | null;
      notes: string | null;
      referee_name: string | null;
    }>(
      `SELECT
         m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
         sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
         m.group_id, tg.code AS group_code, tg.name AS group_name,
         m.stage, m.round_name, m.match_number, m.bracket_slot,
         m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code,
         ${L("hb.name")} AS home_bank_name, hb.slug AS home_bank_slug,
         m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code,
         ${L("ab.name")} AS away_bank_name, ab.slug AS away_bank_slug,
         m.home_placeholder, m.away_placeholder,
         m.venue_id, v.name AS venue_name, v.city AS venue_city, v.address AS venue_address,
         m.scheduled_at, m.status, m.home_score, m.away_score,
         m.home_penalties, m.away_penalties, m.winner_team_id,
         m.result_confirmed_at, public.bsl_get_public_staff_name(m.result_confirmed_by) AS confirmed_by_name, m.disputed_at, m.notes,
         m.referee_name
       FROM matches m
       LEFT JOIN tournaments trn ON trn.id = m.tournament_id
       JOIN disciplines sp ON sp.id = m.discipline_id
       LEFT JOIN tournament_groups tg ON tg.id = m.group_id
       LEFT JOIN teams ht ON ht.id = m.home_team_id
       LEFT JOIN organizations hb ON hb.id = ht.organization_id
       LEFT JOIN teams at ON at.id = m.away_team_id
       LEFT JOIN organizations ab ON ab.id = at.organization_id
       LEFT JOIN venues v ON v.id = m.venue_id
       WHERE m.id = $1
       LIMIT 1`,
      [matchId]
    );

    const m = matchRes.rows[0];
    if (!m) return null;

    const eventsRes = await tx.query<{
      id: string;
      team_id: string;
      team_name: string;
      player_id: string | null;
      player_name: string | null;
      jersey_number: number | null;
      event_type: MatchEventType;
      minute: number;
      extra_minute: number | null;
      note: string | null;
    }>(
      `SELECT me.id, me.team_id, ${L("tm.name")} AS team_name,
              me.player_id, p.full_name AS player_name, p.jersey_number,
              me.event_type, me.minute, me.extra_minute, me.note
       FROM match_events me
       JOIN teams tm ON tm.id = me.team_id
       LEFT JOIN players p ON p.id = me.player_id
       WHERE me.match_id = $1
       ORDER BY me.minute ASC, COALESCE(me.extra_minute, 0) ASC, me.created_at ASC`,
      [matchId]
    );

    const photosRes = await tx.query<{ id: string; image_url: string; created_at: string }>(
      `SELECT id, image_url, created_at
       FROM match_photos
       WHERE match_id = $1
       ORDER BY created_at ASC
       LIMIT 3`,
      [matchId]
    );
    const organizerRes = m.tournament_id
      ? await tx.query<{ organizer_id: string | null }>(
          "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
          [m.tournament_id]
        )
      : null;
    // Pupils are on match photos: a school that has not allowed them (or
    // withdrew its consent) blocks uploads and hides the photos from viewers.
    const photosBlockedRes = await tx.query<{ blocked: boolean }>(
      `SELECT ${matchPhotosBlockedSql("$1")} AS blocked`,
      [matchId]
    );
    const photosBlocked = photosBlockedRes.rows[0]?.blocked ?? true;

    return {
      photosBlocked,
      photos: photosRes.rows.map((ph) => ({
        id: ph.id,
        // The address must not reach the page either: staff only need the id to delete.
        imageUrl: photosBlocked ? null : ph.image_url,
        createdAt: new Date(ph.created_at).toISOString(),
      })),
      tournamentOrganizerId: organizerRes?.rows[0]?.organizer_id ?? null,
      match: {
        id: m.id,
        tournamentId: m.tournament_id,
        tournamentName: m.tournament_name,
        tournamentSlug: m.tournament_slug,
        sportNameRu: m.sport_name_ru,
        sportNameUz: m.sport_name_uz,
        groupId: m.group_id,
        groupCode: m.group_code,
        groupName: m.group_name,
        stage: m.stage,
        roundName: m.round_name,
        matchNumber: m.match_number,
        bracketSlot: m.bracket_slot,
        homeTeamId: m.home_team_id,
        homeTeamName: m.home_team_name,
        homeTeamCode: m.home_team_code,
        homeBankName: m.home_bank_name,
        homeBankSlug: m.home_bank_slug,
        awayTeamId: m.away_team_id,
        awayTeamName: m.away_team_name,
        awayTeamCode: m.away_team_code,
        awayBankName: m.away_bank_name,
        awayBankSlug: m.away_bank_slug,
        homePlaceholder: m.home_placeholder,
        awayPlaceholder: m.away_placeholder,
        venueId: m.venue_id,
        venueName: m.venue_name,
        venueCity: m.venue_city,
        venueAddress: m.venue_address,
        refereeName: m.referee_name,
        scheduledAt: m.scheduled_at ? new Date(m.scheduled_at).toISOString() : null,
        status: m.status,
        homeScore: m.home_score,
        awayScore: m.away_score,
        homePenalties: m.home_penalties,
        awayPenalties: m.away_penalties,
        winnerTeamId: m.winner_team_id,
        resultConfirmedAt: m.result_confirmed_at
          ? new Date(m.result_confirmed_at).toISOString()
          : null,
        confirmedByName: m.confirmed_by_name,
        disputed: m.disputed_at !== null && m.result_confirmed_at === null,
        notes: m.notes,
      },
      events: eventsRes.rows.map((e) => ({
        id: e.id,
        teamId: e.team_id,
        teamName: e.team_name,
        playerId: e.player_id,
        playerName: e.player_name,
        jerseyNumber: e.jersey_number,
        eventType: e.event_type,
        minute: e.minute,
        extraMinute: e.extra_minute,
        note: e.note,
      })),
    };
  });
}

export async function getBankRankings(filters?: {
  seasonSlug?: string;
  sportSlug?: string;
}): Promise<{
  rankings: BankRankingRow[];
  history: {
    id: string;
    tournamentId: string;
    tournamentName: string;
    seasonName: string;
    sportNameRu: string;
    sportNameUz: string;
    bankName: string;
    bankSlug: string;
    placement: number;
    pointsAwarded: number;
    awardedAt: string;
  }[];
}> {
  const L = await localizedNameColumns();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.seasonSlug && filters.seasonSlug !== "all") {
    params.push(filters.seasonSlug);
    conditions.push(`sea.slug = $${params.length}`);
  }
  if (filters?.sportSlug && filters.sportSlug !== "all") {
    params.push(filters.sportSlug);
    conditions.push(`sp.slug = $${params.length}`);
  }

  const whereSql =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await query<{
    id: string;
    tournament_id: string;
    tournament_name: string;
    season_name: string;
    sport_name_ru: string;
    sport_name_uz: string;
    bank_id: string;
    bank_name: string;
    short_name: string;
    bank_slug: string;
    logo_url: string | null;
    placement: number;
    points_awarded: number;
    awarded_at: string;
  }>(
    `SELECT ra.id, ra.tournament_id, trn.name AS tournament_name,
            sea.name AS season_name, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
            b.id AS bank_id, ${L("b.name")} AS bank_name, ${L("b.short_name")} AS short_name, b.slug AS bank_slug, b.logo_url,
            ra.placement, ra.points_awarded, ra.awarded_at
     FROM ranking_awards ra
     JOIN organizations b ON b.id = ra.organization_id
     JOIN tournaments trn ON trn.id = ra.tournament_id
     JOIN seasons sea ON sea.id = ra.season_id
     JOIN disciplines sp ON sp.id = ra.discipline_id
     ${whereSql}
     ORDER BY ra.awarded_at DESC, ra.placement ASC`,
    params
  );

  const rankings = aggregateBankRankings(
    res.rows.map((r) => ({
      bankId: r.bank_id,
      bankName: r.bank_name,
      shortName: r.short_name,
      bankSlug: r.bank_slug,
      logoUrl: r.logo_url,
      placement: r.placement,
      pointsAwarded: r.points_awarded,
    }))
  );

  const history = res.rows.map((r) => ({
    id: r.id,
    tournamentId: r.tournament_id,
    tournamentName: r.tournament_name,
    seasonName: r.season_name,
    sportNameRu: r.sport_name_ru,
    sportNameUz: r.sport_name_uz,
    bankName: r.bank_name,
    bankSlug: r.bank_slug,
    placement: r.placement,
    pointsAwarded: r.points_awarded,
    awardedAt: new Date(r.awarded_at).toISOString(),
  }));

  return { rankings, history };
}

export async function getHomepageData() {
  const L = await localizedNameColumns();
  const [tournaments, banks, rankingsResult, recentMatchesRes, liveOrUpcomingRes] =
    await Promise.all([
      listTournaments(),
      listPublicBanks(),
      getBankRankings(),
      query<{
        id: string;
        tournament_id: string;
        tournament_name: string;
        tournament_slug: string;
        stage: MatchStage;
        round_name: string;
        match_number: number;
        home_team_id: string | null;
        home_team_name: string | null;
        home_team_code: string | null;
        away_team_id: string | null;
        away_team_name: string | null;
        away_team_code: string | null;
        home_placeholder: string | null;
        away_placeholder: string | null;
        venue_name: string | null;
        venue_city: string | null;
        scheduled_at: string | null;
        status: MatchStatus;
        home_score: number | null;
        away_score: number | null;
        home_penalties: number | null;
        away_penalties: number | null;
        winner_team_id: string | null;
        result_confirmed_at: string | null;
      }>(
        `SELECT m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
                m.stage, m.round_name, m.match_number,
                m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         JOIN tournaments trn ON trn.id = m.tournament_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status = 'FINISHED' AND m.result_confirmed_at IS NOT NULL AND trn.archived_at IS NULL
         ORDER BY m.result_confirmed_at DESC
         LIMIT 6`
      ),
      query<{
        id: string;
        tournament_id: string;
        tournament_name: string;
        tournament_slug: string;
        stage: MatchStage;
        round_name: string;
        match_number: number;
        home_team_id: string | null;
        home_team_name: string | null;
        home_team_code: string | null;
        away_team_id: string | null;
        away_team_name: string | null;
        away_team_code: string | null;
        home_placeholder: string | null;
        away_placeholder: string | null;
        venue_name: string | null;
        venue_city: string | null;
        scheduled_at: string | null;
        status: MatchStatus;
        home_score: number | null;
        away_score: number | null;
        home_penalties: number | null;
        away_penalties: number | null;
        winner_team_id: string | null;
        result_confirmed_at: string | null;
      }>(
        `SELECT m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
                m.stage, m.round_name, m.match_number,
                m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         JOIN tournaments trn ON trn.id = m.tournament_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status IN ('LIVE', 'SCHEDULED') AND trn.archived_at IS NULL
         ORDER BY CASE m.status WHEN 'LIVE' THEN 0 ELSE 1 END, m.scheduled_at ASC NULLS LAST
         LIMIT 4`
      ),
    ]);

  const mapMatch = (
    m: (typeof recentMatchesRes.rows)[number]
  ): MatchSummary => ({
    id: m.id,
    tournamentId: m.tournament_id,
    tournamentName: m.tournament_name,
    tournamentSlug: m.tournament_slug,
    groupId: null,
    groupCode: null,
    groupName: null,
    stage: m.stage,
    roundName: m.round_name,
    matchNumber: m.match_number,
    bracketSlot: null,
    homeTeamId: m.home_team_id,
    homeTeamName: m.home_team_name,
    homeTeamCode: m.home_team_code,
    homeBankSlug: null,
    awayTeamId: m.away_team_id,
    awayTeamName: m.away_team_name,
    awayTeamCode: m.away_team_code,
    awayBankSlug: null,
    homePlaceholder: m.home_placeholder,
    awayPlaceholder: m.away_placeholder,
    venueId: null,
    venueName: m.venue_name,
    venueCity: m.venue_city,
    scheduledAt: m.scheduled_at ? new Date(m.scheduled_at).toISOString() : null,
    status: m.status,
    homeScore: m.home_score,
    awayScore: m.away_score,
    homePenalties: m.home_penalties,
    awayPenalties: m.away_penalties,
    winnerTeamId: m.winner_team_id,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
    resultConfirmedAt: m.result_confirmed_at
      ? new Date(m.result_confirmed_at).toISOString()
      : null,
  });

  return {
    tournaments: tournaments.slice(0, 6),
    banks: banks.slice(0, 8),
    rankings: rankingsResult.rankings.slice(0, 6),
    recentResults: recentMatchesRes.rows.map(mapMatch),
    featuredMatches: liveOrUpcomingRes.rows.map(mapMatch),
  };
}

export async function getBankDashboardData(
  bankId: string,
  actor?: TenantActor | null
) {
  const effectiveActor: TenantActor = actor ?? {
    id: "",
    role: "ORG_MANAGER",
    organizationId: bankId,
    bankId,
  };

  return withTenantTransaction(effectiveActor, async (tx) => {
    const bankRes = await tx.query<{
      id: string;
      name: string;
      short_name: string;
      slug: string;
      license_number: string | null;
      city: string;
      website_url: string | null;
      logo_url: string | null;
      description_ru: string;
      description_uz: string;
      status: BankStatus;
      type: OrganizationType;
      match_photos_consent_at: string | null;
    }>(
      `SELECT id, name, short_name, slug, license_number, city, website_url, logo_url,
              description_ru, description_uz, status, type, match_photos_consent_at
       FROM organizations WHERE id = $1 LIMIT 1`,
      [bankId]
    );
    const teamsRes = await tx.query<{
      id: string;
      name: string;
      short_code: string;
      sport_id: string;
      sport_slug: string;
      sport_name_ru: string;
      sport_name_uz: string;
      captain_name: string | null;
      coach_name: string | null;
    }>(
      `SELECT t.id, t.name, t.short_code, t.discipline_id AS sport_id, sp.slug AS sport_slug,
              sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
              t.captain_name, t.coach_name
       FROM teams t
       JOIN disciplines sp ON sp.id = t.discipline_id
       WHERE t.organization_id = $1 AND t.is_active = TRUE
       ORDER BY t.created_at DESC`,
      [bankId]
    );
    const playersRes = await tx.query<{
      id: string;
      primary_team_id: string | null;
      full_name: string;
      position: PlayerPosition;
      jersey_number: number | null;
      birth_year: number | null;
      hemis_student_id: string | null;
      hemis_certificate_url: string | null;
      hemis_verified_at: string | null;
      school_class: string | null;
    }>(
      `SELECT id, primary_team_id, full_name, position, jersey_number, birth_year,
              hemis_student_id, hemis_certificate_url, hemis_verified_at, school_class
       FROM players
       WHERE organization_id = $1 AND is_active = TRUE
       ORDER BY jersey_number ASC NULLS LAST, full_name ASC`,
      [bankId]
    );
    const entriesRes = await tx.query<{
      id: string;
      tournament_id: string;
      tournament_name: string;
      tournament_status: TournamentStatus;
      team_id: string;
      team_name: string;
      status: EntryStatus;
      review_notes: string | null;
      created_at: string;
    }>(
      `SELECT te.id, te.tournament_id, trn.name AS tournament_name, trn.status AS tournament_status,
              te.team_id, tm.name AS team_name, te.status, te.review_notes, te.created_at
       FROM tournament_entries te
       JOIN tournaments trn ON trn.id = te.tournament_id
       JOIN teams tm ON tm.id = te.team_id
       WHERE te.organization_id = $1
       ORDER BY te.created_at DESC`,
      [bankId]
    );
    const openTournamentsRes = await tx.query<{
      id: string;
      name: string;
      sport_slug: string;
      min_roster_size: number;
      max_roster_size: number;
      status: TournamentStatus;
      sport_id: string;
      division: TournamentDivision;
    }>(
      // Only tournaments this organization may enter: its own division or OPEN ones.
      `SELECT t.id, t.name, sp.slug AS sport_slug, t.min_roster_size, t.max_roster_size, t.status,
              t.discipline_id AS sport_id, t.division
       FROM tournaments t
       JOIN disciplines sp ON sp.id = t.discipline_id
       WHERE t.status = 'REGISTRATION_OPEN' AND t.archived_at IS NULL
         AND (t.division = 'OPEN' OR t.division = $1)
       ORDER BY t.starts_at ASC NULLS LAST`,
      [bankRes.rows[0]?.type ?? "UNIVERSITY"]
    );

    return {
      bank: bankRes.rows[0] ?? null,
      teams: teamsRes.rows,
      players: playersRes.rows,
      entries: entriesRes.rows,
      openTournaments: openTournamentsRes.rows,
    };
  });
}

export async function getAdminOverviewData(actor: TenantActor) {
  return withTenantTransaction(actor, async (tx) => {
    const applicationsRes = await tx.query<{
      id: string;
      organization_type: OrganizationType;
      corporate_kind: CorporateKind | null;
      bank_name: string;
      short_name: string;
      city: string;
      license_number: string | null;
      applicant_name: string;
      applicant_email: string;
      applicant_phone: string;
      applicant_title: string;
      status: string;
      review_notes: string | null;
      created_at: string;
      email_confirmed_at: string | null;
    }>(
      `SELECT id, organization_type, corporate_kind, bank_name, short_name, city, license_number,
              applicant_name, applicant_email, applicant_phone, applicant_title,
              status, review_notes, created_at, email_confirmed_at
       FROM organization_applications
       ORDER BY CASE status WHEN 'PENDING' THEN 0 ELSE 1 END, created_at DESC
       LIMIT 200`
    );
    const usersRes = await tx.query<{
      id: string;
      email: string;
      full_name: string;
      role_code: RoleCode;
      bank_id: string | null;
      bank_name: string | null;
      is_active: boolean;
      created_at: string;
    }>(
      `SELECT u.id, u.email, u.full_name, r.code AS role_code,
              u.organization_id AS bank_id, b.name AS bank_name, u.is_active, u.created_at
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN organizations b ON b.id = u.organization_id
       ORDER BY u.created_at DESC`
    );
    const banksRes = await tx.query<{
      id: string;
      name: string;
      short_name: string;
      slug: string;
      type: OrganizationType;
      status: BankStatus;
      city: string;
      name_uz: string | null;
      short_name_uz: string | null;
    }>(
      `SELECT id, name, short_name, slug, type, status, city, name_uz, short_name_uz FROM organizations ORDER BY name ASC LIMIT 200`
    );
    const seasonsRes = await tx.query<{
      id: string;
      name: string;
      slug: string;
      year: number;
      starts_at: string;
      ends_at: string;
      is_active: boolean;
    }>(
      `SELECT id, name, slug, year, starts_at, ends_at, is_active
       FROM seasons
       ORDER BY is_active DESC, year DESC, starts_at DESC`
    );
    const venuesRes = await tx.query<{
      id: string;
      name: string;
      city: string;
      address: string;
      surface_type: string;
      capacity: number | null;
    }>(
      `SELECT id, name, city, address, surface_type, capacity
       FROM venues
       ORDER BY city ASC, name ASC`
    );
    const invitationsRes = await tx.query<{
      id: string;
      email: string;
      full_name: string;
      role_code: RoleCode;
      bank_name: string | null;
      expires_at: string;
      accepted_at: string | null;
      created_at: string;
    }>(
      `SELECT i.id, i.email, i.full_name, r.code AS role_code,
              b.name AS bank_name, i.expires_at, i.accepted_at, i.created_at
       FROM invitations i
       JOIN roles r ON r.id = i.role_id
       LEFT JOIN organizations b ON b.id = i.organization_id
       ORDER BY i.created_at DESC
       LIMIT 30`
    );
    const auditRes = await tx.query<{
      id: string;
      actor_email: string | null;
      actor_role: string;
      action: string;
      entity_type: string;
      entity_id: string;
      after_json: unknown;
      created_at: string;
    }>(
      `SELECT a.id, u.email AS actor_email, a.actor_role, a.action,
              a.entity_type, a.entity_id, a.after_json, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       ORDER BY a.created_at DESC
       LIMIT 50`
    );

    return {
      applications: applicationsRes.rows,
      users: usersRes.rows,
      banks: banksRes.rows,
      seasons: seasonsRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        year: r.year,
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: new Date(r.ends_at).toISOString(),
        isActive: r.is_active,
      })),
      venues: venuesRes.rows.map((r) => ({
        id: r.id,
        name: r.name,
        city: r.city,
        address: r.address,
        surfaceType: r.surface_type,
        capacity: r.capacity,
      })),
      invitations: invitationsRes.rows.map((r) => {
        const expiresAt = new Date(r.expires_at);
        return {
          id: r.id,
          email: r.email,
          fullName: r.full_name,
          roleCode: r.role_code,
          bankName: r.bank_name,
          expiresAt: expiresAt.toISOString(),
          acceptedAt: r.accepted_at ? new Date(r.accepted_at).toISOString() : null,
          isExpired: !r.accepted_at && expiresAt.getTime() <= Date.now(),
          createdAt: new Date(r.created_at).toISOString(),
        };
      }),
      auditLogs: auditRes.rows,
    };
  });
}

// ============================================================================
// MARRA v2 Read Queries (Rankings, Organization Profile, Seasons, Disciplines)
// ============================================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MarraRankingsMode = "overall" | "sports" | "academics" | "discipline";
export type MarraOrgTypeFilter = OrganizationType | "ALL";

export interface ListDisciplinesResult {
  disciplines: DisciplineRecord[];
  grouped: {
    SPORTS: DisciplineRecord[];
    ACADEMICS: DisciplineRecord[];
  };
}

export interface MarraDisciplineRankingEntry {
  rank: number;
  organizationId: string;
  organizationName: string;
  shortName: string;
  organizationSlug: string;
  organizationType: OrganizationType;
  logoUrl: string | null;
  city: string;
  ratingM: number;
  peakRatingM: number;
  rankTier: MarraRankTier;
  ratedEventsCount: number;
  wins: number;
  draws: number;
  losses: number;
  recentDelta: number;
  isActiveForOverall: boolean;
  activityThreshold: number;
  updatedAt: string;
}

export interface MarraOverallRankingEntry {
  rank: number;
  organizationId: string;
  organizationName: string;
  shortName: string;
  organizationSlug: string;
  organizationType: OrganizationType;
  logoUrl: string | null;
  city: string;
  overallScore: number;
  rawOverallScore: number;
  sportsScore: number;
  academicsScore: number;
  rankTier: MarraRankTier;
  overallRankTier: MarraRankTier;
  activeSportsCount: number;
  activeAcademicsCount: number;
  activeDisciplinesCount: number;
  /** Rated matches in the organization's most played sport (progress to the overall score). */
  sportsMatchesPlayed: number;
  recentDelta: number;
  sports: CategoryScoreBreakdown;
  academics: CategoryScoreBreakdown;
}

export interface MarraRankingsResponse {
  mode: MarraRankingsMode;
  orgType: MarraOrgTypeFilter;
  season: SeasonRecord | null;
  discipline: DisciplineRecord | null;
  context:
    | (OverallSeasonContext & {
        olympiadCountsByDiscipline: Record<string, number>;
      })
    | null;
  rankings: MarraOverallRankingEntry[] | MarraDisciplineRankingEntry[];
}

export interface SeasonWithStatsRecord extends SeasonRecord {
  organizationsCount: number;
  competitionsCount: number;
  completedCompetitionsCount: number;
  ratedEventsCount: number;
  leader: {
    organizationId: string;
    organizationName: string;
    shortName: string;
    organizationSlug: string;
    overallScore: number;
    rankTier: MarraRankTier;
  } | null;
}

async function resolveSeasonRecord(
  seasonIdOrSlug?: string
): Promise<SeasonRecord | null> {
  const trimmed = seasonIdOrSlug?.trim();
  if (trimmed && trimmed !== "all") {
    const isUuid = UUID_PATTERN.test(trimmed);
    const res = await query<{
      id: string;
      name: string;
      slug: string;
      year: number;
      starts_at: string;
      ends_at: string;
      is_active: boolean;
    }>(
      `SELECT id, name, slug, year, starts_at, ends_at, is_active
       FROM seasons
       WHERE ${isUuid ? "id = $1" : "slug = $1"}
       LIMIT 1`,
      [trimmed]
    );
    const row = res.rows[0];
    if (!row) {
      throw new HttpError("Season not found", 404);
    }
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      year: row.year,
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt: new Date(row.ends_at).toISOString(),
      isActive: row.is_active,
    };
  }

  const res = await query<{
    id: string;
    name: string;
    slug: string;
    year: number;
    starts_at: string;
    ends_at: string;
    is_active: boolean;
  }>(
    `SELECT id, name, slug, year, starts_at, ends_at, is_active
     FROM seasons
     ORDER BY is_active DESC, year DESC, starts_at DESC
     LIMIT 1`
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    year: row.year,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    isActive: row.is_active,
  };
}

/**
 * Counts COMPLETED, rated, non-archived academic competitions per discipline in a season.
 * Used as `totalAvailableOlympiadsInDiscipline` for the 50% academic activity threshold.
 */
async function getCompletedRatedOlympiadCountsByDiscipline(
  seasonId: string
): Promise<Map<string, number>> {
  const res = await query<{ discipline_id: string; cnt: number }>(
    `SELECT t.discipline_id, COUNT(*)::int AS cnt
     FROM tournaments t
     JOIN disciplines d ON d.id = t.discipline_id
     WHERE t.season_id = $1
       AND t.status = 'COMPLETED'
       AND t.is_rated = TRUE
       AND t.archived_at IS NULL
       AND d.category = 'ACADEMICS'
       AND (
         EXISTS (SELECT 1 FROM competition_placements cp WHERE cp.tournament_id = t.id)
         OR EXISTS (SELECT 1 FROM ranking_awards ra WHERE ra.tournament_id = t.id)
       )
     GROUP BY t.discipline_id`,
    [seasonId]
  );
  const map = new Map<string, number>();
  for (const row of res.rows) {
    map.set(row.discipline_id, Number(row.cnt));
  }
  return map;
}

async function loadDisciplines(filters?: {
  category?: DisciplineCategory;
  onlyActive?: boolean;
}): Promise<ListDisciplinesResult> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters?.onlyActive !== false) {
    conditions.push("is_active = TRUE");
  }
  if (filters?.category) {
    params.push(filters.category);
    conditions.push(`category = $${params.length}`);
  }

  const whereSql =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const res = await query<{
    id: string;
    slug: string;
    name_ru: string;
    name_uz: string;
    category: DisciplineCategory;
    default_scoring_mode: ScoringMode;
    is_active: boolean;
    rules_summary_ru: string;
    rules_summary_uz: string;
  }>(
    `SELECT id, slug, name_ru, name_uz, category, default_scoring_mode,
            is_active, rules_summary_ru, rules_summary_uz
     FROM disciplines
     ${whereSql}
     ORDER BY CASE category WHEN 'SPORTS' THEN 0 ELSE 1 END, is_active DESC, slug ASC`,
    params
  );

  const disciplines: DisciplineRecord[] = res.rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    nameRu: r.name_ru,
    nameUz: r.name_uz,
    category: r.category,
    defaultScoringMode: r.default_scoring_mode,
    isActive: r.is_active,
    rulesSummaryRu: r.rules_summary_ru,
    rulesSummaryUz: r.rules_summary_uz,
  }));

  return {
    disciplines,
    grouped: {
      SPORTS: disciplines.filter((d) => d.category === "SPORTS"),
      ACADEMICS: disciplines.filter((d) => d.category === "ACADEMICS"),
    },
  };
}

async function loadMarraRankings(params?: {
  mode?: MarraRankingsMode;
  disciplineId?: string;
  seasonId?: string;
  orgType?: MarraOrgTypeFilter;
}): Promise<MarraRankingsResponse> {
  const L = await localizedNameColumns();
  const mode: MarraRankingsMode = params?.mode ?? "overall";
  const orgType: MarraOrgTypeFilter = params?.orgType ?? "UNIVERSITY";

  if (mode === "discipline" && !params?.disciplineId?.trim()) {
    throw new HttpError(
      "disciplineId query parameter is required when mode=discipline",
      400
    );
  }

  const season = await resolveSeasonRecord(params?.seasonId);
  if (!season) {
    return {
      mode,
      orgType,
      season: null,
      discipline: null,
      context: null,
      rankings: [],
    };
  }

  if (mode === "discipline") {
    const discParam = params!.disciplineId!.trim();
    const isDiscUuid = UUID_PATTERN.test(discParam);
    const discRes = await query<{
      id: string;
      slug: string;
      name_ru: string;
      name_uz: string;
      category: DisciplineCategory;
      default_scoring_mode: ScoringMode;
      is_active: boolean;
      rules_summary_ru: string;
      rules_summary_uz: string;
    }>(
      `SELECT id, slug, name_ru, name_uz, category, default_scoring_mode,
              is_active, rules_summary_ru, rules_summary_uz
       FROM disciplines
       WHERE ${isDiscUuid ? "id = $1" : "slug = $1"}
       LIMIT 1`,
      [discParam]
    );
    const discRow = discRes.rows[0];
    if (!discRow) {
      throw new HttpError("Discipline not found", 404);
    }

    const discipline: DisciplineRecord = {
      id: discRow.id,
      slug: discRow.slug,
      nameRu: discRow.name_ru,
      nameUz: discRow.name_uz,
      category: discRow.category,
      defaultScoringMode: discRow.default_scoring_mode,
      isActive: discRow.is_active,
      rulesSummaryRu: discRow.rules_summary_ru,
      rulesSummaryUz: discRow.rules_summary_uz,
    };

    const queryParams: unknown[] = [season.id, discipline.id];
    const orgTypeClause =
      orgType !== "ALL"
        ? `AND o.type = $${queryParams.push(orgType)}`
        : "";

    const [ratingsRes, deltasRes, olympiadMap] = await Promise.all([
      query<{
        organization_id: string;
        name: string;
        short_name: string;
        slug: string;
        type: OrganizationType;
        logo_url: string | null;
        city: string;
        rating_m: number;
        peak_rating_m: number;
        rated_events_count: number;
        wins: number;
        draws: number;
        losses: number;
        updated_at: string;
      }>(
        `SELECT r.organization_id, ${L("o.name")} AS name, ${L("o.short_name")} AS short_name, o.slug, o.type, o.logo_url, o.city,
                r.rating_m, r.peak_rating_m, r.rated_events_count, r.wins, r.draws, r.losses,
                r.updated_at
         FROM organization_discipline_ratings r
         JOIN organizations o ON o.id = r.organization_id
         WHERE r.season_id = $1
           AND r.discipline_id = $2
           AND o.status = 'VERIFIED'
           ${orgTypeClause}
         ORDER BY r.rating_m DESC, r.wins DESC, r.rated_events_count DESC, o.name ASC`,
        queryParams
      ),
      query<{ organization_id: string; delta: number }>(
        `SELECT DISTINCT ON (rl.organization_id)
                rl.organization_id, rl.delta
         FROM rating_ledger rl
         WHERE rl.season_id = $1 AND rl.discipline_id = $2
         ORDER BY rl.organization_id, rl.created_at DESC`,
        [season.id, discipline.id]
      ),
      discipline.category === "ACADEMICS"
        ? getCompletedRatedOlympiadCountsByDiscipline(season.id)
        : Promise.resolve(new Map<string, number>()),
    ]);

    const deltaMap = new Map(
      deltasRes.rows.map((d) => [d.organization_id, Number(d.delta)])
    );
    const availableOlympiads =
      discipline.category === "ACADEMICS"
        ? (olympiadMap.get(discipline.id) ?? 0)
        : 0;
    const threshold = getDisciplineActivityThreshold(
      discipline.category,
      availableOlympiads
    );

    const rankings: MarraDisciplineRankingEntry[] = ratingsRes.rows.map(
      (r, idx) => {
        const ratingM = Number(r.rating_m);
        const ratedEventsCount = Number(r.rated_events_count);
        const effectiveEvents =
          discipline.category === "ACADEMICS" && availableOlympiads === 0
            ? 0
            : ratedEventsCount;
        const activeForOverall = isDisciplineActiveForOverall({
          disciplineId: discipline.id,
          category: discipline.category,
          ratingM,
          ratedEventsCount: effectiveEvents,
          totalAvailableOlympiadsInDiscipline: availableOlympiads,
        });

        return {
          rank: idx + 1,
          organizationId: r.organization_id,
          organizationName: r.name,
          shortName: r.short_name,
          organizationSlug: r.slug,
          organizationType: r.type,
          logoUrl: r.logo_url,
          city: r.city,
          ratingM,
          peakRatingM: Number(r.peak_rating_m),
          rankTier: getMarraRankTier(ratingM),
          ratedEventsCount,
          wins: Number(r.wins),
          draws: Number(r.draws),
          losses: Number(r.losses),
          recentDelta: deltaMap.get(r.organization_id) ?? 0,
          isActiveForOverall: activeForOverall,
          activityThreshold: threshold,
          updatedAt: new Date(r.updated_at).toISOString(),
        };
      }
    );

    return {
      mode,
      orgType,
      season,
      discipline,
      context: null,
      rankings,
    };
  }

  // Overall / Sports / Academics modes
  const orgParams: unknown[] = [];
  const orgTypeWhere =
    orgType !== "ALL" ? `AND type = $${orgParams.push(orgType)}` : "";

  const ratingParams: unknown[] = [season.id];
  const ratingOrgTypeWhere =
    orgType !== "ALL" ? `AND o.type = $${ratingParams.push(orgType)}` : "";

  const ledgerCategoryClause =
    mode === "sports"
      ? "AND d.category = 'SPORTS'"
      : mode === "academics"
        ? "AND d.category = 'ACADEMICS'"
        : "";

  const [disciplinesRes, orgsRes, ratingsRes, olympiadMap, deltasRes] =
    await Promise.all([
      listDisciplines({ onlyActive: true }),
      query<{
        id: string;
        name: string;
        short_name: string;
        slug: string;
        type: OrganizationType;
        logo_url: string | null;
        city: string;
      }>(
        `SELECT id, ${L("name")} AS name, ${L("short_name")} AS short_name, slug, type, logo_url, city
         FROM organizations
         WHERE status = 'VERIFIED'
           ${orgTypeWhere}
         ORDER BY name ASC`,
        orgParams
      ),
      query<{
        organization_id: string;
        discipline_id: string;
        category: DisciplineCategory;
        rating_m: number;
        rated_events_count: number;
      }>(
        `SELECT r.organization_id, r.discipline_id, d.category,
                r.rating_m, r.rated_events_count
         FROM organization_discipline_ratings r
         JOIN disciplines d ON d.id = r.discipline_id
         JOIN organizations o ON o.id = r.organization_id
         WHERE r.season_id = $1
           AND o.status = 'VERIFIED'
           AND d.is_active = TRUE
           ${ratingOrgTypeWhere}`,
        ratingParams
      ),
      getCompletedRatedOlympiadCountsByDiscipline(season.id),
      query<{ organization_id: string; delta: number }>(
        `SELECT DISTINCT ON (rl.organization_id)
                rl.organization_id, rl.delta
         FROM rating_ledger rl
         JOIN disciplines d ON d.id = rl.discipline_id
         WHERE rl.season_id = $1
           ${ledgerCategoryClause}
         ORDER BY rl.organization_id, rl.created_at DESC`,
        [season.id]
      ),
    ]);

  const deltaMap = new Map(
    deltasRes.rows.map((d) => [d.organization_id, Number(d.delta)])
  );

  // Group DisciplineActivityInput per organization.
  // For ACADEMICS: if totalAvailableOlympiadsInDiscipline === 0, NO org qualifies as active
  // in that discipline (effective ratedEventsCount forced to 0 so threshold >= 1 is never met).
  const inputsByOrg = new Map<string, DisciplineActivityInput[]>();

  for (const row of ratingsRes.rows) {
    const ratingM = Number(row.rating_m);
    const availableOlympiads =
      row.category === "ACADEMICS"
        ? (olympiadMap.get(row.discipline_id) ?? 0)
        : 0;
    const effectiveRatedEventsCount =
      row.category === "ACADEMICS" && availableOlympiads === 0
        ? 0
        : Number(row.rated_events_count);

    const item: DisciplineActivityInput = {
      disciplineId: row.discipline_id,
      category: row.category,
      ratingM,
      ratedEventsCount: effectiveRatedEventsCount,
      ...(row.category === "ACADEMICS"
        ? { totalAvailableOlympiadsInDiscipline: availableOlympiads }
        : {}),
    };

    const list = inputsByOrg.get(row.organization_id);
    if (list) {
      list.push(item);
    } else {
      inputsByOrg.set(row.organization_id, [item]);
    }
  }

  // Sports actually played (a rated result) in this division this season.
  const playedSports = new Set(
    ratingsRes.rows
      .filter(
        (row) =>
          row.category === "SPORTS" && Number(row.rated_events_count) > 0
      )
      .map((row) => row.discipline_id)
  );

  const seasonContext: OverallSeasonContext = {
    totalSportsDisciplinesInSeason: Math.max(1, playedSports.size),
    totalAcademicsDisciplinesInSeason: disciplinesRes.grouped.ACADEMICS.length,
  };

  const computed = orgsRes.rows.map((org) => {
    const result = computeOrganizationOverall(
      {
        organizationId: org.id,
        organizationName: org.name,
        organizationSlug: org.slug,
        disciplines: inputsByOrg.get(org.id) ?? [],
        // Only schools combine sport with olympiads (50/50). Universities are
        // ranked on sport alone for now (owner, Dec 2026); corporates always.
        sportsOnly: org.type !== "SCHOOL",
      },
      seasonContext
    );
    const sportsScore = Math.round(result.sports.categoryScore);
    const academicsScore = Math.round(result.academics.categoryScore);

    return {
      organizationId: org.id,
      organizationName: org.name,
      shortName: org.short_name,
      organizationSlug: org.slug,
      organizationType: org.type,
      logoUrl: org.logo_url,
      city: org.city,
      overallScore: result.overallScore,
      rawOverallScore: result.rawOverallScore,
      sportsScore,
      academicsScore,
      rankTier:
        mode === "sports"
          ? getMarraRankTier(sportsScore)
          : mode === "academics"
            ? getMarraRankTier(academicsScore)
            : result.rankTier,
      overallRankTier: result.rankTier,
      activeSportsCount: result.sports.activeDisciplinesCount,
      activeAcademicsCount: result.academics.activeDisciplinesCount,
      activeDisciplinesCount:
        result.sports.activeDisciplinesCount +
        result.academics.activeDisciplinesCount,
      sportsMatchesPlayed: Math.max(
        0,
        ...(inputsByOrg.get(org.id) ?? [])
          .filter((d) => d.category === "SPORTS")
          .map((d) => d.ratedEventsCount)
      ),
      recentDelta: deltaMap.get(org.id) ?? 0,
      sports: result.sports,
      academics: result.academics,
    };
  });

  const sorted = computed.toSorted((a, b) => {
    if (mode === "sports") {
      if (b.sportsScore !== a.sportsScore) return b.sportsScore - a.sportsScore;
      if (b.sports.categoryScore !== a.sports.categoryScore) {
        return b.sports.categoryScore - a.sports.categoryScore;
      }
      if (b.sports.sumRatingM !== a.sports.sumRatingM) {
        return b.sports.sumRatingM - a.sports.sumRatingM;
      }
      if (b.overallScore !== a.overallScore) {
        return b.overallScore - a.overallScore;
      }
      return a.organizationName.localeCompare(b.organizationName);
    }
    if (mode === "academics") {
      if (b.academicsScore !== a.academicsScore) {
        return b.academicsScore - a.academicsScore;
      }
      if (b.academics.categoryScore !== a.academics.categoryScore) {
        return b.academics.categoryScore - a.academics.categoryScore;
      }
      if (b.academics.sumRatingM !== a.academics.sumRatingM) {
        return b.academics.sumRatingM - a.academics.sumRatingM;
      }
      if (b.overallScore !== a.overallScore) {
        return b.overallScore - a.overallScore;
      }
      return a.organizationName.localeCompare(b.organizationName);
    }
    // overall
    if (b.overallScore !== a.overallScore) {
      return b.overallScore - a.overallScore;
    }
    if (b.rawOverallScore !== a.rawOverallScore) {
      return b.rawOverallScore - a.rawOverallScore;
    }
    if (b.sports.categoryScore !== a.sports.categoryScore) {
      return b.sports.categoryScore - a.sports.categoryScore;
    }
    if (b.academics.categoryScore !== a.academics.categoryScore) {
      return b.academics.categoryScore - a.academics.categoryScore;
    }
    return a.organizationName.localeCompare(b.organizationName);
  });

  const rankings: MarraOverallRankingEntry[] = sorted.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));

  const olympiadCountsByDiscipline: Record<string, number> = {};
  for (const [discId, count] of olympiadMap.entries()) {
    olympiadCountsByDiscipline[discId] = count;
  }

  return {
    mode,
    orgType,
    season,
    discipline: null,
    context: {
      ...seasonContext,
      olympiadCountsByDiscipline,
    },
    rankings,
  };
}

async function loadOrganizationProfile(
  slugOrId: string,
  seasonIdOrSlug?: string
) {
  const L = await localizedNameColumns();
  const trimmed = slugOrId.trim();
  const isUuid = UUID_PATTERN.test(trimmed);

  const orgRes = await query<{
    id: string;
    name: string;
    short_name: string;
    slug: string;
    type: OrganizationType;
    corporate_kind: CorporateKind | null;
    license_number: string | null;
    city: string;
    website_url: string | null;
    logo_url: string | null;
    description_ru: string;
    description_uz: string;
    status: BankStatus;
    verified_at: string | null;
    created_at: string;
  }>(
    `SELECT id, ${L("name")} AS name, ${L("short_name")} AS short_name, slug, type, corporate_kind, license_number, city, website_url, logo_url,
            description_ru, description_uz, status, verified_at, created_at
     FROM organizations
     WHERE ${isUuid ? "id = $1" : "slug = $1"} AND status = 'VERIFIED'
     LIMIT 1`,
    [trimmed]
  );

  const org = orgRes.rows[0];
  if (!org) return null;

  const season = await resolveSeasonRecord(seasonIdOrSlug);

  const [
    overallData,
    disciplineRatingsRes,
    olympiadMap,
    ledgerRes,
    awardsRes,
    extraPlacementsRes,
    teamsRes,
    pastRatingsRes,
    pastAwardsRes,
  ] = await Promise.all([
    season
      ? getMarraRankings({
          mode: "overall",
          seasonId: season.id,
          orgType: org.type,
        })
      : Promise.resolve(null),
    season
      ? query<{
          id: string;
          discipline_id: string;
          discipline_slug: string;
          discipline_name_ru: string;
          discipline_name_uz: string;
          category: DisciplineCategory;
          default_scoring_mode: ScoringMode;
          rating_m: number;
          peak_rating_m: number;
          rated_events_count: number;
          wins: number;
          draws: number;
          losses: number;
          updated_at: string;
        }>(
          `SELECT r.id, r.discipline_id, d.slug AS discipline_slug,
                  d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
                  d.category, d.default_scoring_mode,
                  r.rating_m, r.peak_rating_m, r.rated_events_count,
                  r.wins, r.draws, r.losses, r.updated_at
           FROM organization_discipline_ratings r
           JOIN disciplines d ON d.id = r.discipline_id
           WHERE r.season_id = $1 AND r.organization_id = $2
           ORDER BY CASE d.category WHEN 'SPORTS' THEN 0 ELSE 1 END, r.rating_m DESC, d.slug ASC`,
          [season.id, org.id]
        )
      : Promise.resolve({ rows: [], rowCount: 0 }),
    season
      ? getCompletedRatedOlympiadCountsByDiscipline(season.id)
      : Promise.resolve(new Map<string, number>()),
    query<{
      id: string;
      season_id: string;
      season_name: string;
      season_slug: string;
      discipline_id: string;
      discipline_slug: string;
      discipline_name_ru: string;
      discipline_name_uz: string;
      category: DisciplineCategory;
      source_type: RatingLedgerSourceType;
      source_id: string | null;
      rating_before: number;
      delta: number;
      rating_after: number;
      meta_json: Record<string, unknown>;
      created_at: string;
    }>(
      `SELECT rl.id, rl.season_id, s.name AS season_name, s.slug AS season_slug,
              rl.discipline_id, d.slug AS discipline_slug,
              d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
              d.category, rl.source_type, rl.source_id,
              rl.rating_before, rl.delta, rl.rating_after, rl.meta_json, rl.created_at
       FROM rating_ledger rl
       JOIN disciplines d ON d.id = rl.discipline_id
       JOIN seasons s ON s.id = rl.season_id
       WHERE rl.organization_id = $1
       ORDER BY rl.created_at DESC
       LIMIT 25`,
      [org.id]
    ),
    query<{
      id: string;
      tournament_id: string;
      tournament_name: string;
      tournament_slug: string;
      tier: TournamentTier;
      scoring_mode: ScoringMode;
      season_id: string;
      season_name: string;
      season_slug: string;
      discipline_id: string;
      discipline_slug: string;
      discipline_name_ru: string;
      discipline_name_uz: string;
      category: DisciplineCategory;
      team_id: string | null;
      team_name: string | null;
      placement: number;
      points_awarded: number;
      score: string | null;
      awarded_at: string;
    }>(
      `SELECT ra.id, ra.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
              trn.tier, trn.scoring_mode,
              ra.season_id, sea.name AS season_name, sea.slug AS season_slug,
              ra.discipline_id, d.slug AS discipline_slug,
              d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
              d.category, ra.team_id, ${L("tm.name")} AS team_name,
              ra.placement, ra.points_awarded,
              cp.score::text AS score, ra.awarded_at
       FROM ranking_awards ra
       JOIN tournaments trn ON trn.id = ra.tournament_id
       JOIN seasons sea ON sea.id = ra.season_id
       JOIN disciplines d ON d.id = ra.discipline_id
       LEFT JOIN teams tm ON tm.id = ra.team_id
       LEFT JOIN competition_placements cp
         ON cp.tournament_id = ra.tournament_id AND cp.organization_id = ra.organization_id
       WHERE ra.organization_id = $1
       ORDER BY ra.awarded_at DESC, ra.placement ASC`,
      [org.id]
    ),
    query<{
      id: string;
      tournament_id: string;
      tournament_name: string;
      tournament_slug: string;
      tier: TournamentTier;
      scoring_mode: ScoringMode;
      season_id: string;
      season_name: string;
      season_slug: string;
      discipline_id: string;
      discipline_slug: string;
      discipline_name_ru: string;
      discipline_name_uz: string;
      category: DisciplineCategory;
      team_id: string | null;
      team_name: string | null;
      placement: number;
      score: string | null;
      created_at: string;
    }>(
      `SELECT cp.id, cp.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
              trn.tier, trn.scoring_mode,
              trn.season_id, sea.name AS season_name, sea.slug AS season_slug,
              trn.discipline_id, d.slug AS discipline_slug,
              d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
              d.category, cp.team_id, ${L("tm.name")} AS team_name,
              cp.placement, cp.score::text AS score, cp.created_at
       FROM competition_placements cp
       JOIN tournaments trn ON trn.id = cp.tournament_id
       JOIN seasons sea ON sea.id = trn.season_id
       JOIN disciplines d ON d.id = trn.discipline_id
       LEFT JOIN teams tm ON tm.id = cp.team_id
       LEFT JOIN ranking_awards ra
         ON ra.tournament_id = cp.tournament_id AND ra.organization_id = cp.organization_id
       WHERE cp.organization_id = $1 AND ra.id IS NULL
       ORDER BY cp.created_at DESC`,
      [org.id]
    ),
    query<{
      id: string;
      name: string;
      short_code: string;
      discipline_id: string;
      discipline_slug: string;
      discipline_name_ru: string;
      discipline_name_uz: string;
      category: DisciplineCategory;
      players_count: string;
    }>(
      `SELECT t.id, ${L("t.name")} AS name, t.short_code,
              d.id AS discipline_id, d.slug AS discipline_slug,
              d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
              d.category,
              (SELECT COUNT(*)::text FROM team_rosters tr WHERE tr.team_id = t.id AND tr.tournament_id IS NULL AND tr.status = 'ACTIVE') AS players_count
       FROM teams t
       JOIN disciplines d ON d.id = t.discipline_id
       WHERE t.organization_id = $1 AND t.is_active = TRUE
       ORDER BY t.created_at ASC`,
      [org.id]
    ),
    query<{
      season_id: string;
      season_name: string;
      season_slug: string;
      year: number;
      is_active: boolean;
      disciplines_count: string;
      avg_rating_m: string;
      peak_rating_m: number;
      total_rated_events: string;
      wins: string;
      draws: string;
      losses: string;
    }>(
      `SELECT r.season_id, s.name AS season_name, s.slug AS season_slug, s.year, s.is_active,
              COUNT(*)::text AS disciplines_count,
              ROUND(AVG(r.rating_m))::text AS avg_rating_m,
              MAX(r.peak_rating_m) AS peak_rating_m,
              SUM(r.rated_events_count)::text AS total_rated_events,
              SUM(r.wins)::text AS wins,
              SUM(r.draws)::text AS draws,
              SUM(r.losses)::text AS losses
       FROM organization_discipline_ratings r
       JOIN seasons s ON s.id = r.season_id
       WHERE r.organization_id = $1
         ${season ? "AND r.season_id <> $2" : ""}
       GROUP BY r.season_id, s.name, s.slug, s.year, s.is_active, s.starts_at
       ORDER BY s.year DESC, s.starts_at DESC`,
      season ? [org.id, season.id] : [org.id]
    ),
    query<{
      season_id: string;
      awards_count: string;
      championships: string;
      podiums: string;
      total_points: string;
    }>(
      `SELECT season_id,
              COUNT(*)::text AS awards_count,
              COUNT(*) FILTER (WHERE placement = 1)::text AS championships,
              COUNT(*) FILTER (WHERE placement <= 3)::text AS podiums,
              COALESCE(SUM(points_awarded), 0)::text AS total_points
       FROM ranking_awards
       WHERE organization_id = $1
       GROUP BY season_id`,
      [org.id]
    ),
  ]);

  const rankedEntry = (
    (overallData?.rankings ?? []) as MarraOverallRankingEntry[]
  ).find((r) => r.organizationId === org.id);

  const mappedDisciplines = disciplineRatingsRes.rows.map((r) => {
    const ratingM = Number(r.rating_m);
    const ratedEventsCount = Number(r.rated_events_count);
    const availableOlympiads =
      r.category === "ACADEMICS" ? (olympiadMap.get(r.discipline_id) ?? 0) : 0;
    const effectiveEvents =
      r.category === "ACADEMICS" && availableOlympiads === 0
        ? 0
        : ratedEventsCount;
    const threshold = getDisciplineActivityThreshold(
      r.category,
      availableOlympiads
    );

    return {
      id: r.id,
      disciplineId: r.discipline_id,
      disciplineSlug: r.discipline_slug,
      disciplineNameRu: r.discipline_name_ru,
      disciplineNameUz: r.discipline_name_uz,
      category: r.category,
      defaultScoringMode: r.default_scoring_mode,
      ratingM,
      peakRatingM: Number(r.peak_rating_m),
      rankTier: getMarraRankTier(ratingM),
      ratedEventsCount,
      wins: Number(r.wins),
      draws: Number(r.draws),
      losses: Number(r.losses),
      isActiveForOverall: isDisciplineActiveForOverall({
        disciplineId: r.discipline_id,
        category: r.category,
        ratingM,
        ratedEventsCount: effectiveEvents,
        totalAvailableOlympiadsInDiscipline: availableOlympiads,
      }),
      activityThreshold: threshold,
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  });

  const pastAwardsMap = new Map(pastAwardsRes.rows.map((a) => [a.season_id, a]));

  const trophiesAndPlacements = [
    ...awardsRes.rows.map((a) => ({
      id: a.id,
      tournamentId: a.tournament_id,
      tournamentName: a.tournament_name,
      tournamentSlug: a.tournament_slug,
      tier: a.tier,
      scoringMode: a.scoring_mode,
      seasonId: a.season_id,
      seasonName: a.season_name,
      seasonSlug: a.season_slug,
      disciplineId: a.discipline_id,
      disciplineSlug: a.discipline_slug,
      disciplineNameRu: a.discipline_name_ru,
      disciplineNameUz: a.discipline_name_uz,
      category: a.category,
      teamId: a.team_id,
      teamName: a.team_name,
      placement: a.placement,
      pointsAwarded: Number(a.points_awarded),
      score: a.score !== null ? Number(a.score) : null,
      awardedAt: new Date(a.awarded_at).toISOString(),
    })),
    ...extraPlacementsRes.rows.map((p) => ({
      id: p.id,
      tournamentId: p.tournament_id,
      tournamentName: p.tournament_name,
      tournamentSlug: p.tournament_slug,
      tier: p.tier,
      scoringMode: p.scoring_mode,
      seasonId: p.season_id,
      seasonName: p.season_name,
      seasonSlug: p.season_slug,
      disciplineId: p.discipline_id,
      disciplineSlug: p.discipline_slug,
      disciplineNameRu: p.discipline_name_ru,
      disciplineNameUz: p.discipline_name_uz,
      category: p.category,
      teamId: p.team_id,
      teamName: p.team_name,
      placement: p.placement,
      pointsAwarded: 0,
      score: p.score !== null ? Number(p.score) : null,
      awardedAt: new Date(p.created_at).toISOString(),
    })),
  ];

  return {
    organization: {
      id: org.id,
      name: org.name,
      shortName: org.short_name,
      slug: org.slug,
      type: org.type,
      corporateKind: org.corporate_kind,
      licenseNumber: org.license_number,
      city: org.city,
      websiteUrl: org.website_url,
      logoUrl: org.logo_url,
      descriptionRu: org.description_ru,
      descriptionUz: org.description_uz,
      status: org.status,
      verifiedAt: org.verified_at ? new Date(org.verified_at).toISOString() : null,
      createdAt: new Date(org.created_at).toISOString(),
    },
    season,
    currentRatings: {
      overallRank: rankedEntry?.rank ?? null,
      overallScore: rankedEntry?.overallScore ?? 0,
      rawOverallScore: rankedEntry?.rawOverallScore ?? 0,
      sportsScore: rankedEntry?.sportsScore ?? 0,
      academicsScore: rankedEntry?.academicsScore ?? 0,
      rankTier: rankedEntry?.rankTier ?? getMarraRankTier(0),
      activeSportsCount: rankedEntry?.activeSportsCount ?? 0,
      activeAcademicsCount: rankedEntry?.activeAcademicsCount ?? 0,
      sportsBreakdown: rankedEntry?.sports ?? null,
      academicsBreakdown: rankedEntry?.academics ?? null,
      sports: mappedDisciplines.filter((d) => d.category === "SPORTS"),
      academics: mappedDisciplines.filter((d) => d.category === "ACADEMICS"),
    },
    teams: teamsRes.rows.map((t) => ({
      id: t.id,
      name: t.name,
      shortCode: t.short_code,
      disciplineId: t.discipline_id,
      disciplineSlug: t.discipline_slug,
      disciplineNameRu: t.discipline_name_ru,
      disciplineNameUz: t.discipline_name_uz,
      category: t.category,
      playersCount: Number(t.players_count),
    })),
    recentLedger: ledgerRes.rows.map((l) => ({
      id: l.id,
      seasonId: l.season_id,
      seasonName: l.season_name,
      seasonSlug: l.season_slug,
      disciplineId: l.discipline_id,
      disciplineSlug: l.discipline_slug,
      disciplineNameRu: l.discipline_name_ru,
      disciplineNameUz: l.discipline_name_uz,
      category: l.category,
      sourceType: l.source_type,
      sourceId: l.source_id,
      ratingBefore: Number(l.rating_before),
      delta: Number(l.delta),
      ratingAfter: Number(l.rating_after),
      metaJson: l.meta_json ?? {},
      createdAt: new Date(l.created_at).toISOString(),
    })),
    trophiesAndPlacements,
    pastSeasons: pastRatingsRes.rows.map((ps) => {
      const awardAgg = pastAwardsMap.get(ps.season_id);
      return {
        seasonId: ps.season_id,
        seasonName: ps.season_name,
        seasonSlug: ps.season_slug,
        year: ps.year,
        isActive: ps.is_active,
        disciplinesCount: Number(ps.disciplines_count),
        avgRatingM: Number(ps.avg_rating_m),
        peakRatingM: Number(ps.peak_rating_m),
        totalRatedEvents: Number(ps.total_rated_events),
        wins: Number(ps.wins),
        draws: Number(ps.draws),
        losses: Number(ps.losses),
        awardsCount: awardAgg ? Number(awardAgg.awards_count) : 0,
        championships: awardAgg ? Number(awardAgg.championships) : 0,
        podiums: awardAgg ? Number(awardAgg.podiums) : 0,
        totalAwardPoints: awardAgg ? Number(awardAgg.total_points) : 0,
      };
    }),
  };
}

export interface PublicOrganizationListItem {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  type: OrganizationType;
  corporateKind: CorporateKind | null;
  city: string;
  logoUrl: string | null;
  descriptionRu: string;
  descriptionUz: string;
  teamsCount: number;
  tournamentsCount: number;
  overallScore: number;
  sportsScore: number;
  academicsScore: number;
  overallRank: number | null;
  rankTier: MarraRankTier;
  activeSportsCount: number;
  activeAcademicsCount: number;
  sportsMatchesPlayed: number;
  recentDelta: number;
  disciplines: string[];
}

async function loadPublicOrganizations(filters?: {
  search?: string;
  orgType?: MarraOrgTypeFilter;
  seasonId?: string;
}): Promise<{
  season: SeasonRecord | null;
  organizations: PublicOrganizationListItem[];
}> {
  const L = await localizedNameColumns();
  const orgType: MarraOrgTypeFilter = filters?.orgType ?? "ALL";
  const search = filters?.search?.trim().toLowerCase() ?? "";

  const params: unknown[] = [];
  const clauses: string[] = ["o.status = 'VERIFIED'"];
  if (orgType !== "ALL") {
    params.push(orgType);
    clauses.push(`o.type = $${params.length}`);
  }
  if (search.length > 0) {
    const escaped = escapeSqlLikePattern(search);
    params.push(`%${escaped}%`);
    clauses.push(
      `(LOWER(o.name) LIKE $${params.length} ESCAPE '\\' OR LOWER(COALESCE(o.name_uz, '')) LIKE $${params.length} ESCAPE '\\' OR LOWER(o.short_name) LIKE $${params.length} ESCAPE '\\' OR LOWER(o.city) LIKE $${params.length} ESCAPE '\\')`
    );
  }

  const [orgsRes, rankingsData] = await Promise.all([
    query<{
      id: string;
      name: string;
      short_name: string;
      slug: string;
      type: OrganizationType;
      corporate_kind: CorporateKind | null;
      city: string;
      logo_url: string | null;
      description_ru: string;
      description_uz: string;
      teams_count: string;
      tournaments_count: string;
      discipline_slugs: string | null;
    }>(
      `SELECT
         o.id, ${L("o.name")} AS name, ${L("o.short_name")} AS short_name, o.slug, o.type, o.corporate_kind, o.city,
         o.logo_url, o.description_ru, o.description_uz,
         (SELECT COUNT(*)::text FROM teams t WHERE t.organization_id = o.id AND t.is_active = TRUE) AS teams_count,
         (SELECT COUNT(DISTINCT te.tournament_id)::text FROM tournament_entries te WHERE te.organization_id = o.id AND te.status = 'APPROVED') AS tournaments_count,
         (SELECT STRING_AGG(DISTINCT d.slug, ',') FROM teams t JOIN disciplines d ON d.id = t.discipline_id WHERE t.organization_id = o.id AND t.is_active = TRUE) AS discipline_slugs
       FROM organizations o
       WHERE ${clauses.join(" AND ")}
       ORDER BY o.name ASC
       LIMIT 200`,
      params
    ),
    getMarraRankings({
      mode: "overall",
      seasonId: filters?.seasonId,
      orgType: orgType === "ALL" ? "ALL" : orgType,
    }),
  ]);

  const rankingByOrg = new Map<string, MarraOverallRankingEntry>();
  for (const r of rankingsData.rankings as MarraOverallRankingEntry[]) {
    rankingByOrg.set(r.organizationId, r);
  }

  const organizations: PublicOrganizationListItem[] = orgsRes.rows
    .map((o) => {
      const rankRow = rankingByOrg.get(o.id);
      return {
        id: o.id,
        name: o.name,
        shortName: o.short_name,
        slug: o.slug,
        type: o.type,
        corporateKind: o.corporate_kind,
        city: o.city,
        logoUrl: o.logo_url,
        descriptionRu: o.description_ru,
        descriptionUz: o.description_uz,
        teamsCount: Number(o.teams_count),
        tournamentsCount: Number(o.tournaments_count),
        overallScore: rankRow?.overallScore ?? 0,
        sportsScore: rankRow?.sportsScore ?? 0,
        academicsScore: rankRow?.academicsScore ?? 0,
        overallRank: rankRow?.rank ?? null,
        rankTier: rankRow?.rankTier ?? getMarraRankTier(0),
        activeSportsCount: rankRow?.activeSportsCount ?? 0,
        activeAcademicsCount: rankRow?.activeAcademicsCount ?? 0,
        sportsMatchesPlayed: rankRow?.sportsMatchesPlayed ?? 0,
        recentDelta: rankRow?.recentDelta ?? 0,
        disciplines: o.discipline_slugs
          ? o.discipline_slugs.split(",").filter(Boolean)
          : [],
      };
    })
    .toSorted((a, b) => {
      if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
      return a.name.localeCompare(b.name);
    });

  return {
    season: rankingsData.season,
    organizations,
  };
}

async function loadMarraHomepageData() {
  const L = await localizedNameColumns();
  const locale = await getServerLocale().catch(() => "ru" as const);
  const [
    tournaments,
    universityRankings,
    disciplines,
    recentMatchesRes,
    liveOrUpcomingRes,
    orgCountsRes,
  ] =
    await Promise.all([
      listTournaments(),
      getMarraRankings({ mode: "overall", orgType: "UNIVERSITY" }),
      listDisciplines({ onlyActive: true }),
      query<{
        id: string;
        tournament_id: string | null;
        tournament_name: string | null;
        tournament_slug: string | null;
        discipline_name_ru: string;
        discipline_name_uz: string;
        stage: MatchStage;
        round_name: string;
        match_number: number;
        home_team_id: string | null;
        home_team_name: string | null;
        home_team_code: string | null;
        away_team_id: string | null;
        away_team_name: string | null;
        away_team_code: string | null;
        home_placeholder: string | null;
        away_placeholder: string | null;
        venue_name: string | null;
        venue_city: string | null;
        scheduled_at: string | null;
        status: MatchStatus;
        home_score: number | null;
        away_score: number | null;
        home_penalties: number | null;
        away_penalties: number | null;
        winner_team_id: string | null;
        result_confirmed_at: string | null;
      }>(
        `SELECT m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
                d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
                m.stage, m.round_name, m.match_number,
                m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         LEFT JOIN tournaments trn ON trn.id = m.tournament_id
         JOIN disciplines d ON d.id = m.discipline_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status = 'FINISHED' AND m.result_confirmed_at IS NOT NULL AND trn.archived_at IS NULL
         ORDER BY m.result_confirmed_at DESC
         LIMIT 6`
      ),
      query<{
        id: string;
        tournament_id: string | null;
        tournament_name: string | null;
        tournament_slug: string | null;
        discipline_name_ru: string;
        discipline_name_uz: string;
        stage: MatchStage;
        round_name: string;
        match_number: number;
        home_team_id: string | null;
        home_team_name: string | null;
        home_team_code: string | null;
        away_team_id: string | null;
        away_team_name: string | null;
        away_team_code: string | null;
        home_placeholder: string | null;
        away_placeholder: string | null;
        venue_name: string | null;
        venue_city: string | null;
        scheduled_at: string | null;
        status: MatchStatus;
        home_score: number | null;
        away_score: number | null;
        home_penalties: number | null;
        away_penalties: number | null;
        winner_team_id: string | null;
        result_confirmed_at: string | null;
      }>(
        `SELECT m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
                d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
                m.stage, m.round_name, m.match_number,
                m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         LEFT JOIN tournaments trn ON trn.id = m.tournament_id
         JOIN disciplines d ON d.id = m.discipline_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status IN ('LIVE', 'SCHEDULED') AND trn.archived_at IS NULL
         ORDER BY CASE m.status WHEN 'LIVE' THEN 0 ELSE 1 END, m.scheduled_at ASC NULLS LAST
         LIMIT 4`
      ),
      query<{ type: string; cnt: string }>(
        `SELECT type, COUNT(*)::text AS cnt
         FROM organizations
         WHERE status = 'VERIFIED' AND type IN ('UNIVERSITY', 'CORPORATE')
         GROUP BY type`
      ),
    ]);

  const mapMatch = (
    m: (typeof recentMatchesRes.rows)[number]
  ): MatchSummary => ({
    id: m.id,
    tournamentId: m.tournament_id,
    tournamentName:
      m.tournament_name ??
      (locale === "uz" ? m.discipline_name_uz : m.discipline_name_ru),
    tournamentSlug: m.tournament_slug ?? "",
    groupId: null,
    groupCode: null,
    groupName: null,
    stage: m.stage,
    roundName: m.round_name,
    matchNumber: m.match_number,
    bracketSlot: null,
    homeTeamId: m.home_team_id,
    homeTeamName: m.home_team_name,
    homeTeamCode: m.home_team_code,
    homeBankSlug: null,
    awayTeamId: m.away_team_id,
    awayTeamName: m.away_team_name,
    awayTeamCode: m.away_team_code,
    awayBankSlug: null,
    homePlaceholder: m.home_placeholder,
    awayPlaceholder: m.away_placeholder,
    venueId: null,
    venueName: m.venue_name,
    venueCity: m.venue_city,
    scheduledAt: m.scheduled_at ? new Date(m.scheduled_at).toISOString() : null,
    status: m.status,
    homeScore: m.home_score,
    awayScore: m.away_score,
    homePenalties: m.home_penalties,
    awayPenalties: m.away_penalties,
    winnerTeamId: m.winner_team_id,
    nextMatchId: null,
    nextMatchSlot: null,
    loserNextMatchId: null,
    loserNextMatchSlot: null,
    resultConfirmedAt: m.result_confirmed_at
      ? new Date(m.result_confirmed_at).toISOString()
      : null,
  });

  const topUniversities = (
    universityRankings.rankings as MarraOverallRankingEntry[]
  ).slice(0, 8);

  return {
    season: universityRankings.season,
    rankingsContext: universityRankings.context,
    topUniversities,
    totalUniversitiesCount: Number(
      orgCountsRes.rows.find((r) => r.type === "UNIVERSITY")?.cnt ?? 0
    ),
    totalCorporateCount: Number(
      orgCountsRes.rows.find((r) => r.type === "CORPORATE")?.cnt ?? 0
    ),
    totalTournamentsCount: tournaments.filter((trn) => trn.archivedAt === null).length,
    sportsDisciplinesCount: disciplines.grouped.SPORTS.length,
    academicsDisciplinesCount: disciplines.grouped.ACADEMICS.length,
    tournaments: tournaments.slice(0, 6),
    recentResults: recentMatchesRes.rows.map(mapMatch),
    featuredMatches: liveOrUpcomingRes.rows.map(mapMatch),
  };
}

async function loadSeasonsWithStats(): Promise<SeasonWithStatsRecord[]> {
  const [seasons, orgCountsRes, compCountsRes, ledgerCountsRes] =
    await Promise.all([
      listSeasons(),
      query<{ season_id: string; orgs_count: string }>(
        `SELECT season_id, COUNT(DISTINCT organization_id)::text AS orgs_count
         FROM (
           SELECT season_id, organization_id FROM organization_discipline_ratings
           UNION
           SELECT t.season_id, te.organization_id
           FROM tournament_entries te
           JOIN tournaments t ON t.id = te.tournament_id
           WHERE te.status = 'APPROVED'
           UNION
           SELECT t.season_id, cp.organization_id
           FROM competition_placements cp
           JOIN tournaments t ON t.id = cp.tournament_id
         ) combined
         GROUP BY season_id`
      ),
      query<{
        season_id: string;
        total_count: string;
        completed_count: string;
      }>(
        `SELECT season_id,
                COUNT(*)::text AS total_count,
                COUNT(*) FILTER (WHERE status = 'COMPLETED')::text AS completed_count
         FROM tournaments
         WHERE archived_at IS NULL
         GROUP BY season_id`
      ),
      query<{ season_id: string; events_count: string }>(
        `SELECT season_id, COUNT(*)::text AS events_count
         FROM rating_ledger
         GROUP BY season_id`
      ),
    ]);

  const orgCountMap = new Map(
    orgCountsRes.rows.map((r) => [r.season_id, Number(r.orgs_count)])
  );
  const compCountMap = new Map(
    compCountsRes.rows.map((r) => [
      r.season_id,
      {
        total: Number(r.total_count),
        completed: Number(r.completed_count),
      },
    ])
  );
  const ledgerCountMap = new Map(
    ledgerCountsRes.rows.map((r) => [r.season_id, Number(r.events_count)])
  );

  const boundedSeasons = seasons.slice(0, 20);
  const leaders: Array<SeasonWithStatsRecord["leader"]> = [];
  const BATCH_SIZE = 3;
  for (let offset = 0; offset < boundedSeasons.length; offset += BATCH_SIZE) {
    const batch = boundedSeasons.slice(offset, offset + BATCH_SIZE);
    const batchLeaders = await Promise.all(
      batch.map(async (s) => {
        const ranking = await getMarraRankings({
          mode: "overall",
          seasonId: s.id,
          orgType: "ALL",
        });
        const top = (ranking.rankings as MarraOverallRankingEntry[])[0];
        if (!top || top.overallScore <= 0) return null;
        return {
          organizationId: top.organizationId,
          organizationName: top.organizationName,
          shortName: top.shortName,
          organizationSlug: top.organizationSlug,
          overallScore: top.overallScore,
          rankTier: top.rankTier,
        };
      })
    );
    leaders.push(...batchLeaders);
  }

  return boundedSeasons.map((s, idx) => {
    const comp = compCountMap.get(s.id);
    return {
      ...s,
      organizationsCount: orgCountMap.get(s.id) ?? 0,
      competitionsCount: comp?.total ?? 0,
      completedCompetitionsCount: comp?.completed ?? 0,
      ratedEventsCount: ledgerCountMap.get(s.id) ?? 0,
      leader: leaders[idx] ?? null,
    };
  });
}

export interface StandaloneMatchItem {
  id: string;
  seasonId: string;
  seasonName: string;
  disciplineId: string;
  disciplineSlug: string;
  disciplineNameRu: string;
  disciplineNameUz: string;
  stage: MatchStage;
  matchType: MatchType;
  isRated: boolean;
  roundName: string;
  homeTeamId: string | null;
  homeTeamName: string | null;
  homeTeamCode: string | null;
  homeOrgName: string | null;
  awayTeamId: string | null;
  awayTeamName: string | null;
  awayTeamCode: string | null;
  awayOrgName: string | null;
  venueId: string | null;
  venueName: string | null;
  scheduledAt: string | null;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  winnerTeamId: string | null;
  resultConfirmedAt: string | null;
  notes: string | null;
  challengeId: string | null;
}

async function loadStandaloneMatches(options?: {
  seasonId?: string;
  limit?: number;
}): Promise<StandaloneMatchItem[]> {
  const L = await localizedNameColumns();
  const params: unknown[] = [];
  const clauses = ["m.tournament_id IS NULL"];
  if (options?.seasonId) {
    params.push(options.seasonId);
    clauses.push(`m.season_id = $${params.length}`);
  }
  const limit = Math.min(Math.max(options?.limit ?? 60, 1), 200);
  params.push(limit);

  const res = await query<{
    id: string;
    season_id: string;
    season_name: string;
    discipline_id: string;
    discipline_slug: string;
    discipline_name_ru: string;
    discipline_name_uz: string;
    stage: MatchStage;
    match_type: MatchType;
    is_rated: boolean;
    round_name: string;
    home_team_id: string | null;
    home_team_name: string | null;
    home_team_code: string | null;
    home_org_name: string | null;
    away_team_id: string | null;
    away_team_name: string | null;
    away_team_code: string | null;
    away_org_name: string | null;
    venue_id: string | null;
    venue_name: string | null;
    scheduled_at: string | null;
    status: MatchStatus;
    home_score: number | null;
    away_score: number | null;
    winner_team_id: string | null;
    result_confirmed_at: string | null;
    notes: string | null;
    challenge_id: string | null;
  }>(
    `SELECT
       m.id, m.season_id, sea.name AS season_name,
       m.discipline_id, d.slug AS discipline_slug, d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
       m.stage, m.match_type, m.is_rated, m.round_name,
       m.home_team_id, ${L("ht.name")} AS home_team_name, ht.short_code AS home_team_code, ${L("ho.short_name")} AS home_org_name,
       m.away_team_id, ${L("at.name")} AS away_team_name, at.short_code AS away_team_code, ${L("ao.short_name")} AS away_org_name,
       m.venue_id, v.name AS venue_name,
       m.scheduled_at, m.status, m.home_score, m.away_score, m.winner_team_id,
       m.result_confirmed_at, m.notes,
       mc.id AS challenge_id
     FROM matches m
     JOIN seasons sea ON sea.id = m.season_id
     JOIN disciplines d ON d.id = m.discipline_id
     LEFT JOIN teams ht ON ht.id = m.home_team_id
     LEFT JOIN organizations ho ON ho.id = ht.organization_id
     LEFT JOIN teams at ON at.id = m.away_team_id
     LEFT JOIN organizations ao ON ao.id = at.organization_id
     LEFT JOIN venues v ON v.id = m.venue_id
     LEFT JOIN match_challenges mc ON mc.resulting_match_id = m.id
     WHERE ${clauses.join(" AND ")}
     ORDER BY
       CASE WHEN m.status IN ('SCHEDULED', 'LIVE') THEN 0 ELSE 1 END ASC,
       m.scheduled_at DESC NULLS LAST,
       m.created_at DESC
     LIMIT $${params.length}`,
    params
  );

  return res.rows.map((r) => ({
    id: r.id,
    seasonId: r.season_id,
    seasonName: r.season_name,
    disciplineId: r.discipline_id,
    disciplineSlug: r.discipline_slug,
    disciplineNameRu: r.discipline_name_ru,
    disciplineNameUz: r.discipline_name_uz,
    stage: r.stage,
    matchType: r.match_type,
    isRated: r.is_rated,
    roundName: r.round_name,
    homeTeamId: r.home_team_id,
    homeTeamName: r.home_team_name,
    homeTeamCode: r.home_team_code,
    homeOrgName: r.home_org_name,
    awayTeamId: r.away_team_id,
    awayTeamName: r.away_team_name,
    awayTeamCode: r.away_team_code,
    awayOrgName: r.away_org_name,
    venueId: r.venue_id,
    venueName: r.venue_name,
    scheduledAt: r.scheduled_at ? new Date(r.scheduled_at).toISOString() : null,
    status: r.status,
    homeScore: r.home_score,
    awayScore: r.away_score,
    winnerTeamId: r.winner_team_id,
    resultConfirmedAt: r.result_confirmed_at
      ? new Date(r.result_confirmed_at).toISOString()
      : null,
    notes: r.notes,
    challengeId: r.challenge_id,
  }));
}

export async function listMatchChallenges(actor: TenantActor): Promise<{
  challenges: MatchChallengeRecord[];
  incoming: MatchChallengeRecord[];
  outgoing: MatchChallengeRecord[];
}> {
  const actorOrgId = actor.organizationId ?? actor.bankId ?? null;

  const challenges = await withTenantTransaction(actor, async (tx) => {
    const res = await tx.query<{
      id: string;
      season_id: string;
      season_name: string;
      discipline_id: string;
      discipline_slug: string;
      discipline_name_ru: string;
      discipline_name_uz: string;
      challenger_org_id: string;
      challenger_org_name: string;
      challenger_org_short_name: string;
      challenger_org_slug: string;
      challenger_team_id: string;
      challenger_team_name: string;
      challenger_team_code: string;
      opponent_org_id: string;
      opponent_org_name: string;
      opponent_org_short_name: string;
      opponent_org_slug: string;
      opponent_team_id: string | null;
      opponent_team_name: string | null;
      opponent_team_code: string | null;
      is_rated: boolean;
      proposed_at: string;
      venue: string | null;
      note: string | null;
      status: MatchChallengeStatus;
      resulting_match_id: string | null;
      resulting_match_status: MatchStatus | null;
      resulting_home_score: number | null;
      resulting_away_score: number | null;
      resulting_disputed: boolean;
      my_report_home: number | null;
      my_report_away: number | null;
      photos_blocked: boolean;
      created_by: string;
      responded_by: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT
         mc.id, mc.season_id, sea.name AS season_name,
         mc.discipline_id, d.slug AS discipline_slug, d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz,
         mc.challenger_org_id, co.name AS challenger_org_name, co.short_name AS challenger_org_short_name, co.slug AS challenger_org_slug,
         mc.challenger_team_id, ct.name AS challenger_team_name, ct.short_code AS challenger_team_code,
         mc.opponent_org_id, oo.name AS opponent_org_name, oo.short_name AS opponent_org_short_name, oo.slug AS opponent_org_slug,
         mc.opponent_team_id, ot.name AS opponent_team_name, ot.short_code AS opponent_team_code,
         mc.is_rated, mc.proposed_at, mc.venue, mc.note, mc.status,
         mc.resulting_match_id,
         rm.status AS resulting_match_status,
         rm.home_score AS resulting_home_score,
         rm.away_score AS resulting_away_score,
         (rm.disputed_at IS NOT NULL) AS resulting_disputed,
         msr.home_score AS my_report_home,
         msr.away_score AS my_report_away,
         EXISTS (
           SELECT 1 FROM organizations po
           WHERE po.id IN (mc.challenger_org_id, mc.opponent_org_id)
             AND po.type = 'SCHOOL'
             AND po.match_photos_consent_at IS NULL
         ) AS photos_blocked,
         mc.created_by, mc.responded_by, mc.created_at, mc.updated_at
       FROM match_challenges mc
       JOIN seasons sea ON sea.id = mc.season_id
       JOIN disciplines d ON d.id = mc.discipline_id
       JOIN organizations co ON co.id = mc.challenger_org_id
       JOIN teams ct ON ct.id = mc.challenger_team_id
       JOIN organizations oo ON oo.id = mc.opponent_org_id
       LEFT JOIN teams ot ON ot.id = mc.opponent_team_id
       LEFT JOIN matches rm ON rm.id = mc.resulting_match_id
       LEFT JOIN match_score_reports msr
         ON msr.match_id = rm.id AND msr.organization_id::text = $2
       WHERE (
         $1 IN ('SUPER_ADMIN', 'ORGANIZER')
         OR (
           $1 = 'ORG_MANAGER'
           AND $2 <> ''
           AND (mc.challenger_org_id::text = $2 OR mc.opponent_org_id::text = $2)
         )
       )
       ORDER BY
         CASE mc.status WHEN 'PENDING' THEN 0 WHEN 'ACCEPTED' THEN 1 ELSE 2 END ASC,
         mc.proposed_at ASC,
         mc.created_at DESC`,
      [actor.role, actorOrgId ?? ""]
    );

    return res.rows.map(
      (r): MatchChallengeRecord => ({
        id: r.id,
        seasonId: r.season_id,
        seasonName: r.season_name,
        disciplineId: r.discipline_id,
        disciplineSlug: r.discipline_slug,
        disciplineNameRu: r.discipline_name_ru,
        disciplineNameUz: r.discipline_name_uz,
        challengerOrgId: r.challenger_org_id,
        challengerOrgName: r.challenger_org_name,
        challengerOrgShortName: r.challenger_org_short_name,
        challengerOrgSlug: r.challenger_org_slug,
        challengerTeamId: r.challenger_team_id,
        challengerTeamName: r.challenger_team_name,
        challengerTeamCode: r.challenger_team_code,
        opponentOrgId: r.opponent_org_id,
        opponentOrgName: r.opponent_org_name,
        opponentOrgShortName: r.opponent_org_short_name,
        opponentOrgSlug: r.opponent_org_slug,
        opponentTeamId: r.opponent_team_id,
        opponentTeamName: r.opponent_team_name,
        opponentTeamCode: r.opponent_team_code,
        isRated: r.is_rated,
        proposedAt: new Date(r.proposed_at).toISOString(),
        venue: r.venue,
        note: r.note,
        status: r.status,
        resultingMatchId: r.resulting_match_id,
        resultingMatchStatus: r.resulting_match_status,
        resultingHomeScore: r.resulting_home_score,
        resultingAwayScore: r.resulting_away_score,
        resultingMatchDisputed: r.resulting_disputed,
        myScoreReport:
          r.my_report_home !== null && r.my_report_away !== null
            ? { homeScore: r.my_report_home, awayScore: r.my_report_away }
            : null,
        photosBlocked: r.photos_blocked,
        createdBy: r.created_by,
        respondedBy: r.responded_by,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      })
    );
  });

  const incoming = actorOrgId
    ? challenges.filter((c) => c.opponentOrgId === actorOrgId)
    : [];
  const outgoing = actorOrgId
    ? challenges.filter((c) => c.challengerOrgId === actorOrgId)
    : [];

  return { challenges, incoming, outgoing };
}

export interface ActiveVerifiedTeamOption {
  id: string;
  name: string;
  shortCode: string;
  organizationId: string;
  organizationName: string;
  organizationShortName: string;
  disciplineId: string;
  disciplineSlug: string;
  disciplineNameRu: string;
  disciplineNameUz: string;
}

export async function listActiveVerifiedTeams(): Promise<
  ActiveVerifiedTeamOption[]
> {
  const res = await query<{
    id: string;
    name: string;
    short_code: string;
    organization_id: string;
    organization_name: string;
    organization_short_name: string;
    discipline_id: string;
    discipline_slug: string;
    discipline_name_ru: string;
    discipline_name_uz: string;
  }>(
    `SELECT t.id, t.name, t.short_code,
            o.id AS organization_id, o.name AS organization_name, o.short_name AS organization_short_name,
            d.id AS discipline_id, d.slug AS discipline_slug, d.name_ru AS discipline_name_ru, d.name_uz AS discipline_name_uz
     FROM teams t
     JOIN organizations o ON o.id = t.organization_id
     JOIN disciplines d ON d.id = t.discipline_id
     WHERE t.is_active = TRUE AND o.status = 'VERIFIED' AND d.is_active = TRUE
     ORDER BY d.slug ASC, o.short_name ASC, t.name ASC`
  );

  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    shortCode: r.short_code,
    organizationId: r.organization_id,
    organizationName: r.organization_name,
    organizationShortName: r.organization_short_name,
    disciplineId: r.discipline_id,
    disciplineSlug: r.discipline_slug,
    disciplineNameRu: r.discipline_name_ru,
    disciplineNameUz: r.discipline_name_uz,
  }));
}

/*
 * Public reads, shared by all visitors through the in-memory cache. Searches and
 * answers that depend on the signed-in user always go to the database.
 */
export const listSeasons = cachedPublicRead("listSeasons", loadSeasons);
export const listSports = cachedPublicRead("listSports", loadSports);
export const listPublicBanks = cachedPublicRead("listPublicBanks", loadPublicBanks, (...[search]) => !search?.trim());
export const listTournaments = cachedPublicRead("listTournaments", loadTournaments, (...[filters]) => !filters?.actor);
export const getTournamentDetail = cachedPublicRead("getTournamentDetail", loadTournamentDetail, (...[, actor]) => !actor);
export const getMatchDetail = cachedPublicRead("getMatchDetail", loadMatchDetail);
export const listDisciplines = cachedPublicRead("listDisciplines", loadDisciplines);
export const getMarraRankings = cachedPublicRead("getMarraRankings", loadMarraRankings);
export const getOrganizationProfile = cachedPublicRead("getOrganizationProfile", loadOrganizationProfile);
export const listPublicOrganizations = cachedPublicRead("listPublicOrganizations", loadPublicOrganizations, (...[filters]) => !filters?.search?.trim());
export const getMarraHomepageData = cachedPublicRead("getMarraHomepageData", loadMarraHomepageData);
export const listSeasonsWithStats = cachedPublicRead("listSeasonsWithStats", loadSeasonsWithStats);
export const listStandaloneMatches = cachedPublicRead("listStandaloneMatches", loadStandaloneMatches);
