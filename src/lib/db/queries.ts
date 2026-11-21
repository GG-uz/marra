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
import type {
  BankRankingRow,
  BankRecord,
  BankStatus,
  EntryStatus,
  MatchEventType,
  MatchStage,
  MatchStatus,
  MatchSummary,
  PlayerPosition,
  RankingPolicy,
  RoleCode,
  StandingRow,
  TournamentFormat,
  TournamentStatus,
} from "@/types/domain";

export interface PublicBankListItem extends BankRecord {
  teamsCount: number;
  tournamentsCount: number;
  totalRankingPoints: number;
  sports: string[];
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

export async function listSeasons(): Promise<SeasonRecord[]> {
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

export async function listSports(onlyActive = false): Promise<SportRecord[]> {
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
     FROM sports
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

export async function listPublicBanks(search?: string): Promise<PublicBankListItem[]> {
  const params: unknown[] = [];
  let searchClause = "";
  if (search && search.trim().length > 0) {
    params.push(`%${search.trim().toLowerCase()}%`);
    searchClause = `AND (LOWER(b.name) LIKE $1 OR LOWER(b.short_name) LIKE $1 OR LOWER(b.city) LIKE $1)`;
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
  }>(
    `SELECT
       b.id, b.name, b.short_name, b.slug, b.license_number, b.city,
       b.website_url, b.logo_url, b.description_ru, b.description_uz,
       b.status, b.verified_at, b.created_at,
       (SELECT COUNT(*)::text FROM teams t WHERE t.bank_id = b.id AND t.is_active = TRUE) AS teams_count,
       (SELECT COUNT(DISTINCT te.tournament_id)::text FROM tournament_entries te WHERE te.bank_id = b.id AND te.status = 'APPROVED') AS tournaments_count,
       (SELECT COALESCE(SUM(ra.points_awarded), 0)::text FROM ranking_awards ra WHERE ra.bank_id = b.id) AS total_points,
       (SELECT STRING_AGG(DISTINCT sp.slug, ',') FROM teams t JOIN sports sp ON sp.id = t.sport_id WHERE t.bank_id = b.id AND t.is_active = TRUE) AS sport_slugs
     FROM banks b
     WHERE b.status = 'VERIFIED'
       ${searchClause}
     ORDER BY COALESCE((SELECT SUM(ra.points_awarded) FROM ranking_awards ra WHERE ra.bank_id = b.id), 0) DESC, b.name ASC`,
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
  }));
}

export async function getPublicBankBySlug(slug: string) {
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
    `SELECT id, name, short_name, slug, license_number, city, website_url, logo_url,
            description_ru, description_uz, status, verified_at, created_at
     FROM banks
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
      captain_name: string | null;
      coach_name: string | null;
      sport_slug: string;
      sport_name_ru: string;
      sport_name_uz: string;
      players_count: string;
    }>(
      `SELECT t.id, t.name, t.short_code, t.captain_name, t.coach_name,
              sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
              (SELECT COUNT(*)::text FROM team_rosters tr WHERE tr.team_id = t.id AND tr.tournament_id IS NULL AND tr.status = 'ACTIVE') AS players_count
       FROM teams t
       JOIN sports sp ON sp.id = t.sport_id
       WHERE t.bank_id = $1 AND t.is_active = TRUE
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
              tm.name AS team_name, ra.placement, ra.points_awarded, ra.awarded_at
       FROM ranking_awards ra
       JOIN tournaments trn ON trn.id = ra.tournament_id
       JOIN seasons sea ON sea.id = ra.season_id
       JOIN sports sp ON sp.id = ra.sport_id
       LEFT JOIN teams tm ON tm.id = ra.team_id
       WHERE ra.bank_id = $1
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
      captainName: t.captain_name,
      coachName: t.coach_name,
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

export async function listTournaments(filters?: {
  sportSlug?: string;
  status?: string;
  seasonSlug?: string;
  includeArchived?: boolean;
}): Promise<TournamentListItem[]> {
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
       t.sport_id, sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
       t.organizer_id, org.full_name AS organizer_name,
       t.name, t.slug, t.description_ru, t.description_uz, t.rules_ru, t.rules_uz,
       t.format, t.status, t.max_teams, t.min_roster_size, t.max_roster_size,
       t.starts_at, t.ends_at, t.ranking_policy_json, t.completed_at,
       t.archived_at, t.archive_reason,
       t.champion_team_id, ct.name AS champion_team_name, cb.name AS champion_bank_name,
       (SELECT COUNT(*)::text FROM tournament_entries te WHERE te.tournament_id = t.id AND te.status = 'APPROVED') AS approved_teams_count,
       (SELECT COUNT(*)::text FROM tournament_entries te WHERE te.tournament_id = t.id) AS entries_count,
       (SELECT COUNT(*)::text FROM matches m WHERE m.tournament_id = t.id) AS matches_count,
       (SELECT COUNT(*)::text FROM ranking_awards ra WHERE ra.tournament_id = t.id) AS awards_count
     FROM tournaments t
     JOIN seasons sea ON sea.id = t.season_id
     JOIN sports sp ON sp.id = t.sport_id
     LEFT JOIN users org ON org.id = t.organizer_id
     LEFT JOIN teams ct ON ct.id = t.champion_team_id
     LEFT JOIN banks cb ON cb.id = ct.bank_id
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
    const entriesCount = Number(r.entries_count);
    const matchesCount = Number(r.matches_count);
    const awardsCount = Number(r.awards_count);
    const archivedAt = r.archived_at ? new Date(r.archived_at).toISOString() : null;
    const canDeleteDraft =
      archivedAt === null &&
      (r.status === "UPCOMING" || r.status === "REGISTRATION_OPEN") &&
      entriesCount === 0 &&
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

export async function getTournamentDetail(
  idOrSlug: string,
  actor: TenantActor | null = null
) {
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
         t.sport_id, sp.slug AS sport_slug, sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
         t.organizer_id, org.full_name AS organizer_name,
         t.name, t.slug, t.description_ru, t.description_uz, t.rules_ru, t.rules_uz,
         t.format, t.status, t.max_teams, t.min_roster_size, t.max_roster_size,
         t.starts_at, t.ends_at, t.ranking_policy_json, t.completed_at,
         t.archived_at, t.archive_reason,
         t.champion_team_id, ct.name AS champion_team_name,
         cb.name AS champion_bank_name, cb.slug AS champion_bank_slug
       FROM tournaments t
       JOIN seasons sea ON sea.id = t.season_id
       JOIN sports sp ON sp.id = t.sport_id
       LEFT JOIN users org ON org.id = t.organizer_id
       LEFT JOIN teams ct ON ct.id = t.champion_team_id
       LEFT JOIN banks cb ON cb.id = ct.bank_id
       WHERE ${isUuid ? "t.id = $1" : "t.slug = $1"}
       LIMIT 1`,
      [idOrSlug]
    );

    const row = trnRes.rows[0];
    if (!row) return null;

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
      `SELECT te.id, te.team_id, tm.name AS team_name, tm.short_code,
              te.bank_id, b.name AS bank_name, b.short_name AS bank_short_name, b.slug AS bank_slug,
              te.status, te.created_at,
              (SELECT COUNT(*)::text FROM team_rosters tr WHERE tr.team_id = te.team_id AND tr.tournament_id = te.tournament_id AND tr.status = 'ACTIVE') AS roster_count
       FROM tournament_entries te
       JOIN teams tm ON tm.id = te.team_id
       JOIN banks b ON b.id = te.bank_id
       WHERE te.tournament_id = $1
       ORDER BY te.created_at ASC`,
      [row.id]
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
      `SELECT gm.group_id, gm.team_id, tm.name AS team_name, tm.short_code,
              b.id AS bank_id, b.name AS bank_name, b.slug AS bank_slug,
              gm.manual_tiebreak_rank
       FROM group_memberships gm
       JOIN teams tm ON tm.id = gm.team_id
       JOIN banks b ON b.id = tm.bank_id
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
         m.home_team_id, ht.name AS home_team_name, ht.short_code AS home_team_code, hb.slug AS home_bank_slug,
         m.away_team_id, at.name AS away_team_name, at.short_code AS away_team_code, ab.slug AS away_bank_slug,
         m.home_placeholder, m.away_placeholder,
         m.venue_id, v.name AS venue_name, v.city AS venue_city,
         m.scheduled_at, m.status, m.home_score, m.away_score,
         m.home_penalties, m.away_penalties, m.winner_team_id,
         m.next_match_id, m.next_match_slot, m.loser_next_match_id, m.loser_next_match_slot,
         m.result_confirmed_at
       FROM matches m
       LEFT JOIN tournament_groups tg ON tg.id = m.group_id
       LEFT JOIN teams ht ON ht.id = m.home_team_id
       LEFT JOIN banks hb ON hb.id = ht.bank_id
       LEFT JOIN teams at ON at.id = m.away_team_id
       LEFT JOIN banks ab ON ab.id = at.bank_id
       LEFT JOIN venues v ON v.id = m.venue_id
       WHERE m.tournament_id = $1
       ORDER BY
         CASE m.stage
           WHEN 'GROUP' THEN 1
           WHEN 'QUARTERFINAL' THEN 2
           WHEN 'SEMIFINAL' THEN 3
           WHEN 'THIRD_PLACE' THEN 4
           WHEN 'FINAL' THEN 5
         END,
         m.match_number ASC,
         m.scheduled_at ASC NULLS LAST`,
      [row.id]
    );
    const awardsRes = await tx.query<{
      bank_id: string;
      bank_name: string;
      bank_slug: string;
      team_name: string | null;
      placement: number;
      points_awarded: number;
    }>(
      `SELECT ra.bank_id, b.name AS bank_name, b.slug AS bank_slug,
              tm.name AS team_name, ra.placement, ra.points_awarded
       FROM ranking_awards ra
       JOIN banks b ON b.id = ra.bank_id
       LEFT JOIN teams tm ON tm.id = ra.team_id
       WHERE ra.tournament_id = $1
       ORDER BY ra.placement ASC`,
      [row.id]
    );

    const teamPlayers: Record<
      string,
      {
        id: string;
        fullName: string;
        jerseyNumber: number | null;
        position: string;
      }[]
    > = {};
    if (actor?.role === "ORGANIZER" || actor?.role === "SUPER_ADMIN") {
      const rosterRes = await tx.query<{
        team_id: string;
        player_id: string;
        full_name: string;
        jersey_number: number | null;
        position: string;
      }>(
        `SELECT tr.team_id, p.id AS player_id, p.full_name,
                COALESCE(tr.jersey_number, p.jersey_number) AS jersey_number,
                COALESCE(tr.position, p.position) AS position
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
          awardsRes.rows.length === 0,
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
        bankSlug: a.bank_slug,
        teamName: a.team_name,
        placement: a.placement,
        pointsAwarded: a.points_awarded,
      })),
      teamPlayers,
    };
  });
}

export async function getMatchDetail(matchId: string) {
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
      notes: string | null;
    }>(
      `SELECT
         m.id, m.tournament_id, trn.name AS tournament_name, trn.slug AS tournament_slug,
         sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
         m.group_id, tg.code AS group_code, tg.name AS group_name,
         m.stage, m.round_name, m.match_number, m.bracket_slot,
         m.home_team_id, ht.name AS home_team_name, ht.short_code AS home_team_code,
         hb.name AS home_bank_name, hb.slug AS home_bank_slug,
         m.away_team_id, at.name AS away_team_name, at.short_code AS away_team_code,
         ab.name AS away_bank_name, ab.slug AS away_bank_slug,
         m.home_placeholder, m.away_placeholder,
         m.venue_id, v.name AS venue_name, v.city AS venue_city, v.address AS venue_address,
         m.scheduled_at, m.status, m.home_score, m.away_score,
         m.home_penalties, m.away_penalties, m.winner_team_id,
         m.result_confirmed_at, cu.full_name AS confirmed_by_name, m.notes
       FROM matches m
       JOIN tournaments trn ON trn.id = m.tournament_id
       JOIN sports sp ON sp.id = trn.sport_id
       LEFT JOIN tournament_groups tg ON tg.id = m.group_id
       LEFT JOIN teams ht ON ht.id = m.home_team_id
       LEFT JOIN banks hb ON hb.id = ht.bank_id
       LEFT JOIN teams at ON at.id = m.away_team_id
       LEFT JOIN banks ab ON ab.id = at.bank_id
       LEFT JOIN venues v ON v.id = m.venue_id
       LEFT JOIN users cu ON cu.id = m.result_confirmed_by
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
      `SELECT me.id, me.team_id, tm.name AS team_name,
              me.player_id, p.full_name AS player_name, p.jersey_number,
              me.event_type, me.minute, me.extra_minute, me.note
       FROM match_events me
       JOIN teams tm ON tm.id = me.team_id
       LEFT JOIN players p ON p.id = me.player_id
       WHERE me.match_id = $1
       ORDER BY me.minute ASC, COALESCE(me.extra_minute, 0) ASC, me.created_at ASC`,
      [matchId]
    );

    return {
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
            b.id AS bank_id, b.name AS bank_name, b.short_name, b.slug AS bank_slug, b.logo_url,
            ra.placement, ra.points_awarded, ra.awarded_at
     FROM ranking_awards ra
     JOIN banks b ON b.id = ra.bank_id
     JOIN tournaments trn ON trn.id = ra.tournament_id
     JOIN seasons sea ON sea.id = ra.season_id
     JOIN sports sp ON sp.id = ra.sport_id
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
                m.home_team_id, ht.name AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, at.name AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         JOIN tournaments trn ON trn.id = m.tournament_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status = 'FINISHED' AND m.result_confirmed_at IS NOT NULL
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
                m.home_team_id, ht.name AS home_team_name, ht.short_code AS home_team_code,
                m.away_team_id, at.name AS away_team_name, at.short_code AS away_team_code,
                m.home_placeholder, m.away_placeholder,
                v.name AS venue_name, v.city AS venue_city,
                m.scheduled_at, m.status, m.home_score, m.away_score,
                m.home_penalties, m.away_penalties, m.winner_team_id, m.result_confirmed_at
         FROM matches m
         JOIN tournaments trn ON trn.id = m.tournament_id
         LEFT JOIN teams ht ON ht.id = m.home_team_id
         LEFT JOIN teams at ON at.id = m.away_team_id
         LEFT JOIN venues v ON v.id = m.venue_id
         WHERE m.status IN ('LIVE', 'SCHEDULED')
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
    role: "BANK_MANAGER",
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
    }>(
      `SELECT id, name, short_name, slug, license_number, city, website_url, logo_url,
              description_ru, description_uz, status
       FROM banks WHERE id = $1 LIMIT 1`,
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
      `SELECT t.id, t.name, t.short_code, t.sport_id, sp.slug AS sport_slug,
              sp.name_ru AS sport_name_ru, sp.name_uz AS sport_name_uz,
              t.captain_name, t.coach_name
       FROM teams t
       JOIN sports sp ON sp.id = t.sport_id
       WHERE t.bank_id = $1 AND t.is_active = TRUE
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
    }>(
      `SELECT id, primary_team_id, full_name, position, jersey_number, birth_year
       FROM players
       WHERE bank_id = $1 AND is_active = TRUE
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
       WHERE te.bank_id = $1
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
    }>(
      `SELECT t.id, t.name, sp.slug AS sport_slug, t.min_roster_size, t.max_roster_size, t.status
       FROM tournaments t
       JOIN sports sp ON sp.id = t.sport_id
       WHERE t.status = 'REGISTRATION_OPEN' AND t.archived_at IS NULL
       ORDER BY t.starts_at ASC NULLS LAST`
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
    }>(
      `SELECT id, bank_name, short_name, city, license_number,
              applicant_name, applicant_email, applicant_phone, applicant_title,
              status, review_notes, created_at
       FROM bank_applications
       ORDER BY CASE status WHEN 'PENDING' THEN 0 ELSE 1 END, created_at DESC`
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
              u.bank_id, b.name AS bank_name, u.is_active, u.created_at
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN banks b ON b.id = u.bank_id
       ORDER BY u.created_at DESC`
    );
    const banksRes = await tx.query<{
      id: string;
      name: string;
      short_name: string;
      slug: string;
      status: BankStatus;
      city: string;
    }>(
      `SELECT id, name, short_name, slug, status, city FROM banks ORDER BY name ASC`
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
       LEFT JOIN banks b ON b.id = i.bank_id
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
