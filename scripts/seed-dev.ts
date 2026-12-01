/**
 * STRICTLY ISOLATED DEVELOPMENT SEED SCRIPT (MARRA Universities: Sports + Academics).
 * Populates 8 Uzbekistan universities, 5 disciplines (Football, Volleyball, Chess, Mathematics, IT/Algorithms),
 * M-rating leaderboards, a completed football tournament, a completed academic olympiad, and an active cup.
 * Uses synthetic `.example` emails and synthetic player names — zero real PII.
 * Refuses to execute in NODE_ENV=production.
 */
import { closeDb, ensureDbReady, query } from "../src/lib/db/client";
import { hashPassword } from "../src/lib/auth/password";
import {
  completeTournamentTx,
  confirmMatchResultTx,
} from "../src/lib/db/tournament-ops";
import {
  computeNonEloTournamentAwards,
  getTierRankingPolicy,
} from "../src/lib/domain/non-elo-engine";
import type { SessionUser } from "../src/types/domain";

async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_SEED !== "true"
  ) {
    console.error(
      "[MARRA seed-dev] Refusing to seed dev data in production environment."
    );
    process.exit(1);
  }

  if (process.env.DATABASE_URL?.trim() && process.env.ALLOW_DEV_SEED !== "true") {
    console.error(
      "[MARRA seed-dev] Refusing to seed dev data against external DATABASE_URL (could be production). Unset DATABASE_URL to use local PGlite."
    );
    process.exit(1);
  }

  await ensureDbReady({ preferDirect: true });

  const existingSeason = await query<{ id: string }>(
    "SELECT id FROM seasons WHERE slug = 'season-2026' LIMIT 1"
  );
  if (existingSeason.rows.length > 0) {
    console.info(
      "[MARRA seed-dev] Development seed already present (season-2026). Skipping."
    );
    await closeDb();
    return;
  }

  const rolesRes = await query<{ id: string; code: string }>(
    "SELECT id, code FROM roles"
  );
  const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

  const disciplinesRes = await query<{ id: string; slug: string }>(
    "SELECT id, slug FROM disciplines WHERE slug IN ('football', 'volleyball', 'chess', 'mathematics', 'it-algorithms')"
  );
  const discMap = new Map(disciplinesRes.rows.map((d) => [d.slug, d.id]));
  const footballId = discMap.get("football")!;
  const volleyballId = discMap.get("volleyball")!;
  const chessId = discMap.get("chess")!;
  const mathId = discMap.get("mathematics")!;
  const itAlgoId = discMap.get("it-algorithms")!;

  // 1. Seed dev accounts (synthetic .example addresses)
  const devPassHash = hashPassword("BslDemo2026!");

  const adminId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('admin@marra-dev.example', $1, 'Rustam Karimov (Dev Admin)', 'MARRA Commissioner', $2, TRUE, NOW())
       RETURNING id`,
      [devPassHash, roleMap.get("SUPER_ADMIN")]
    )
  ).rows[0]!.id;

  const organizerId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('organizer@marra-dev.example', $1, 'Sardor Alimov (Dev Organizer)', 'Head Tournament Director', $2, TRUE, NOW())
       RETURNING id`,
      [devPassHash, roleMap.get("ORGANIZER")]
    )
  ).rows[0]!.id;

  const organizerActor: SessionUser = {
    id: organizerId,
    email: "organizer@marra-dev.example",
    fullName: "Sardor Alimov (Dev Organizer)",
    role: "ORGANIZER",
    organizationId: null,
    bankId: null,
    bankName: null,
    bankSlug: null,
    bankStatus: null,
  };

  // 2. Seed Season 2026 & Venues in Tashkent
  const seasonId = (
    await query<{ id: string }>(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('Сезон 2026', 'season-2026', 2026, '2026-03-01T00:00:00Z', '2026-12-20T23:59:59Z', TRUE)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueA = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Bunyodkor University Pitch 2', 'Tashkent', 'Chilonzor district, Tashkent', 'artificial_turf', 1200)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueB = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('INHA Tashkent Sports Hall', 'Tashkent', 'Mirzo-Ulugbek district, Tashkent', 'indoor_arena', 1500)
       RETURNING id`
    )
  ).rows[0]!.id;

  // 3. Seed 8 Uzbekistan Universities
  const sampleUniversities = [
    {
      name: "TEAM University",
      shortName: "TEAM",
      slug: "team-university",
      city: "Tashkent",
      email: "manager.team@marra-dev.example",
      managerName: "Dilshod Rahimov",
      teamName: "TEAM Wolves",
      shortCode: "TEAM",
      color: "#E11D38",
      ratings: { football: 1265, volleyball: 1180, chess: 1140, math: 1150, algo: 1250, sportsEvents: 6, acadEvents: 2 },
    },
    {
      name: "WIUT (Westminster International University in Tashkent)",
      shortName: "WIUT",
      slug: "wiut-tashkent",
      city: "Tashkent",
      email: "manager.wiut@marra-dev.example",
      managerName: "Azizbek Tursunov",
      teamName: "WIUT Lions",
      shortCode: "WIUT",
      color: "#0EA5E9",
      ratings: { football: 1220, volleyball: 1240, chess: 1195, math: 1210, algo: 1150, sportsEvents: 6, acadEvents: 2 },
    },
    {
      name: "INHA University in Tashkent",
      shortName: "INHA",
      slug: "inha-tashkent",
      city: "Tashkent",
      email: "manager.inha@marra-dev.example",
      managerName: "Bobur Mirzayev",
      teamName: "INHA Falcons",
      shortCode: "INHA",
      color: "#2563EB",
      ratings: { football: 1155, volleyball: 1110, chess: 1290, math: 1320, algo: 1410, sportsEvents: 6, acadEvents: 2 },
    },
    {
      name: "TUIT (Tashkent University of Information Technologies)",
      shortName: "TUIT",
      slug: "tuit-tashkent",
      city: "Tashkent",
      email: "manager.tuit@marra-dev.example",
      managerName: "Jasur Normatov",
      teamName: "TUIT Cyber",
      shortCode: "TUIT",
      color: "#10B981",
      ratings: { football: 1115, volleyball: 1090, chess: 1230, math: 1260, algo: 1350, sportsEvents: 5, acadEvents: 2 },
    },
    {
      name: "MDIS Tashkent",
      shortName: "MDIS",
      slug: "mdis-tashkent",
      city: "Tashkent",
      email: "manager.mdis@marra-dev.example",
      managerName: "Kamilla Yusupova",
      teamName: "MDIS Eagles",
      shortCode: "MDIS",
      color: "#F59E0B",
      ratings: { football: 1080, volleyball: 1160, chess: 1050, math: 1075, algo: 1060, sportsEvents: 5, acadEvents: 1 },
    },
    {
      name: "Webster University in Tashkent",
      shortName: "Webster",
      slug: "webster-tashkent",
      city: "Tashkent",
      email: "manager.webster@marra-dev.example",
      managerName: "Alisher Nasirov",
      teamName: "Webster Gorloks",
      shortCode: "WEB",
      color: "#8B5CF6",
      ratings: { football: 1045, volleyball: 1130, chess: 1020, math: 1000, algo: 1040, sportsEvents: 5, acadEvents: 0 },
    },
    {
      name: "TDIU (Tashkent State University of Economics)",
      shortName: "TDIU",
      slug: "tdiu-tashkent",
      city: "Tashkent",
      email: "manager.tdiu@marra-dev.example",
      managerName: "Shuhrat Ismailov",
      teamName: "TDIU Finance",
      shortCode: "TDIU",
      color: "#14B8A6",
      ratings: { football: 1030, volleyball: 1015, chess: 1170, math: 1190, algo: 1080, sportsEvents: 5, acadEvents: 2 },
    },
    {
      name: "NUUz (National University of Uzbekistan)",
      shortName: "NUUz",
      slug: "nuuz-tashkent",
      city: "Tashkent",
      email: "manager.nuuz@marra-dev.example",
      managerName: "Oybek Hasanov",
      teamName: "NUUz Classics",
      shortCode: "NUUZ",
      color: "#EC4899",
      ratings: { football: 990, volleyball: 1040, chess: 1275, math: 1430, algo: 1280, sportsEvents: 5, acadEvents: 2 },
    },
  ];

  const createdOrgs: {
    orgId: string;
    teamId: string;
    managerId: string;
    playerIds: string[];
    shortCode: string;
  }[] = [];

  for (const u of sampleUniversities) {
    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (
           name, short_name, slug, type, city, description_ru, description_uz,
           status, verified_at, verified_by
         )
         VALUES ($1, $2, $3, 'UNIVERSITY', $4, $5, $6, 'VERIFIED', NOW(), $7)
         RETURNING id`,
        [
          u.name,
          u.shortName,
          u.slug,
          u.city,
          `Профиль университета ${u.name} в платформе MARRA (Спорт и Академия).`,
          `MARRA platformasidagi ${u.name} universiteti profili (Sport va Akademiya).`,
          adminId,
        ]
      )
    ).rows[0]!.id;

    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, job_title, role_id, organization_id, is_active, email_verified_at)
         VALUES ($1, $2, $3, 'University Athletics & Olympiad Coordinator', $4, $5, TRUE, NOW())
         RETURNING id`,
        [u.email, devPassHash, u.managerName, roleMap.get("ORG_MANAGER"), orgId]
      )
    ).rows[0]!.id;

    const teamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, captain_name, primary_color, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [orgId, footballId, u.teamName, u.shortCode, u.managerName, u.color, managerId]
      )
    ).rows[0]!.id;

    await query(
      `INSERT INTO teams (organization_id, discipline_id, name, short_code, primary_color, created_by)
       VALUES
         ($1, $2, $3, $4, $5, $6),
         ($1, $7, $8, $4, $5, $6)`,
      [
        orgId,
        volleyballId,
        `${u.shortName} Volley`,
        u.shortCode,
        u.color,
        managerId,
        chessId,
        `${u.shortName} Chess`,
      ]
    );

    const positions = [
      "GOALKEEPER",
      "DEFENDER",
      "DEFENDER",
      "MIDFIELDER",
      "MIDFIELDER",
      "FORWARD",
    ] as const;
    const playerIds: string[] = [];

    for (let i = 0; i < positions.length; i += 1) {
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [orgId, teamId, `${u.shortCode} Student ${i + 1}`, positions[i], i + 1, 2002 + (i % 4)]
        )
      ).rows[0]!.id;
      playerIds.push(pid);
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
         VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
        [teamId, pid, i + 1, positions[i], i === 0]
      );
    }

    // Seed MARRA M-ratings for Sports + Academics
    const ratingsList = [
      { discId: footballId, rating: u.ratings.football, events: u.ratings.sportsEvents, src: "ELO_MATCH" },
      { discId: volleyballId, rating: u.ratings.volleyball, events: u.ratings.sportsEvents, src: "ELO_MATCH" },
      { discId: chessId, rating: u.ratings.chess, events: u.ratings.sportsEvents, src: "ELO_MATCH" },
      { discId: mathId, rating: u.ratings.math, events: u.ratings.acadEvents, src: "NON_ELO_TOURNAMENT" },
      { discId: itAlgoId, rating: u.ratings.algo, events: u.ratings.acadEvents, src: "NON_ELO_TOURNAMENT" },
    ] as const;

    for (const item of ratingsList) {
      await query(
        `INSERT INTO organization_discipline_ratings (
           season_id, organization_id, discipline_id, rating_m, peak_rating_m, rated_events_count
         )
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [seasonId, orgId, item.discId, item.rating, Math.max(1000, item.rating), item.events]
      );
      if (item.rating !== 1000) {
        await query(
          `INSERT INTO rating_ledger (
             season_id, organization_id, discipline_id, source_type,
             rating_before, delta, rating_after, meta_json
           )
           VALUES ($1, $2, $3, $4, 1000, $5, $6, '{"seededDev": true}'::jsonb)`,
          [seasonId, orgId, item.discId, item.src, item.rating - 1000, item.rating]
        );
      }
    }

    createdOrgs.push({
      orgId,
      teamId,
      managerId,
      playerIds,
      shortCode: u.shortCode,
    });
  }

  // 4. Completed Tournament 1: MARRA University Spring Football Cup 2026
  const springPolicy = getTierRankingPolicy("CITY");
  const springId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, discipline_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, scoring_mode, tier, is_rated,
         max_teams, min_roster_size, max_roster_size,
         ranking_policy_json, starts_at, ends_at
       )
       VALUES (
         $1, $2, $3,
         'MARRA University Spring Football Cup 2026', 'marra-spring-football-cup-2026',
         'Весенний университетский кубок по футболу среди вузов Узбекистана.',
         'O''zbekiston universitetlari o''rtasidagi bahorgi futbol kubogi.',
         'Групповой этап (3/1/0), затем полуфиналы, матч за 3-е место и финал.',
         'Guruh bosqichi (3/1/0), so''ng yarim final, 3-o''rin va final.',
         'GROUP_AND_KNOCKOUT', 'ACTIVE', 'ELO', 'CITY', TRUE,
         8, 5, 18,
         $4::jsonb, '2026-04-10T13:00:00Z', '2026-05-15T17:00:00Z'
       )
       RETURNING id`,
      [seasonId, footballId, organizerId, JSON.stringify(springPolicy)]
    )
  ).rows[0]!.id;

  const groupAId = (
    await query<{ id: string }>(
      `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
       VALUES ($1, 'A', 'Группа A', 4, 1)
       RETURNING id`,
      [springId]
    )
  ).rows[0]!.id;

  const [t0, t1, t2, t3] = createdOrgs;
  for (const org of [t0!, t1!, t2!, t3!]) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [springId, org.teamId, org.orgId, org.managerId, organizerId]
    );
    for (const pid of org.playerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [org.teamId, pid, springId]
      );
    }
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [springId, groupAId, org.teamId]
    );
  }

  const groupFixtures: [string, string, number, number, string][] = [
    [t0!.teamId, t1!.teamId, 2, 1, "2026-04-12T13:00:00Z"],
    [t2!.teamId, t3!.teamId, 1, 1, "2026-04-12T15:00:00Z"],
    [t0!.teamId, t2!.teamId, 3, 0, "2026-04-19T13:00:00Z"],
    [t1!.teamId, t3!.teamId, 2, 0, "2026-04-19T15:00:00Z"],
    [t0!.teamId, t3!.teamId, 1, 0, "2026-04-26T13:00:00Z"],
    [t1!.teamId, t2!.teamId, 2, 2, "2026-04-26T15:00:00Z"],
  ];

  let mNum = 1;
  for (const [home, away, hs, as, dt] of groupFixtures) {
    const mid = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id, group_id,
           stage, match_type, is_rated, round_name, match_number,
           home_team_id, away_team_id, venue_id, scheduled_at, status
         )
         VALUES ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, $5, $6, $7, $8, $9, $10, 'SCHEDULED')
         RETURNING id`,
        [springId, footballId, seasonId, groupAId, `Тур ${Math.ceil(mNum / 2)}`, mNum, home, away, venueA, dt]
      )
    ).rows[0]!.id;
    await confirmMatchResultTx({ matchId: mid, homeScore: hs, awayScore: as, actor: organizerActor });
    mNum += 1;
  }

  const finalId = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, bracket_slot,
         home_placeholder, away_placeholder, venue_id, scheduled_at, status
       )
       VALUES ($1, $2, $3, 'FINAL', 'CHAMPIONSHIP', TRUE, 'Финал', 10, 'F1', 'Победитель ПФ 1', 'Победитель ПФ 2', $4, '2026-05-15T14:00:00Z', 'SCHEDULED')
       RETURNING id`,
      [springId, footballId, seasonId, venueB]
    )
  ).rows[0]!.id;

  const thirdId = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, bracket_slot,
         home_placeholder, away_placeholder, venue_id, scheduled_at, status
       )
       VALUES ($1, $2, $3, 'THIRD_PLACE', 'CHAMPIONSHIP', TRUE, 'Матч за 3-е место', 9, 'TP1', 'Проигравший ПФ 1', 'Проигравший ПФ 2', $4, '2026-05-15T11:30:00Z', 'SCHEDULED')
       RETURNING id`,
      [springId, footballId, seasonId, venueB]
    )
  ).rows[0]!.id;

  const sf1Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, bracket_slot,
         home_team_id, away_team_id, venue_id, scheduled_at, status,
         next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
       )
       VALUES ($1, $2, $3, 'SEMIFINAL', 'CHAMPIONSHIP', TRUE, 'Полуфинал 1', 7, 'SF1', $4, $5, $6, '2026-05-08T13:00:00Z', 'SCHEDULED', $7, 'HOME', $8, 'HOME')
       RETURNING id`,
      [springId, footballId, seasonId, t0!.teamId, t3!.teamId, venueB, finalId, thirdId]
    )
  ).rows[0]!.id;

  const sf2Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, stage, match_type, is_rated,
         round_name, match_number, bracket_slot,
         home_team_id, away_team_id, venue_id, scheduled_at, status,
         next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
       )
       VALUES ($1, $2, $3, 'SEMIFINAL', 'CHAMPIONSHIP', TRUE, 'Полуфинал 2', 8, 'SF2', $4, $5, $6, '2026-05-08T15:00:00Z', 'SCHEDULED', $7, 'AWAY', $8, 'AWAY')
       RETURNING id`,
      [springId, footballId, seasonId, t1!.teamId, t2!.teamId, venueB, finalId, thirdId]
    )
  ).rows[0]!.id;

  await confirmMatchResultTx({ matchId: sf1Id, homeScore: 2, awayScore: 0, actor: organizerActor });
  await confirmMatchResultTx({
    matchId: sf2Id,
    homeScore: 1,
    awayScore: 1,
    homePenalties: 5,
    awayPenalties: 4,
    actor: organizerActor,
  });
  await confirmMatchResultTx({ matchId: thirdId, homeScore: 1, awayScore: 2, actor: organizerActor });
  await confirmMatchResultTx({ matchId: finalId, homeScore: 3, awayScore: 1, actor: organizerActor });

  await query(
    `INSERT INTO match_events (match_id, team_id, player_id, event_type, minute, created_by)
     VALUES
       ($1, $2, $3, 'GOAL', 18, $6),
       ($1, $4, $5, 'GOAL', 39, $6),
       ($1, $2, $3, 'GOAL', 64, $6),
       ($1, $2, $3, 'PENALTY_GOAL', 81, $6)`,
    [finalId, t0!.teamId, t0!.playerIds[5], t1!.teamId, t1!.playerIds[5], organizerId]
  );

  await completeTournamentTx({ tournamentId: springId, actor: organizerActor });

  // 5. Completed Academic Olympiad (Mathematics / NON_ELO / NATIONAL)
  const mathOlympiadId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, discipline_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, scoring_mode, tier, is_rated,
         max_teams, min_roster_size, max_roster_size,
         ranking_policy_json, starts_at, ends_at, completed_at
       )
       VALUES (
         $1, $2, $3,
         'MARRA University Mathematics Olympiad 2026', 'marra-math-olympiad-2026',
         'Республиканская университетская олимпиада по высшей математике.',
         'Oliy matematika bo''yicha respublika universitet olimpiadasi.',
         'Итоговые места фиксируются по протоколу жюри (тир NATIONAL: 250/150/100/50/25).',
         'Yakuniy o''rinlar hakamlar protokoli asosida belgilanadi (NATIONAL: 250/150/100/50/25).',
         'LEAGUE', 'COMPLETED', 'NON_ELO', 'NATIONAL', TRUE,
         16, 3, 5,
         $4::jsonb, '2026-06-05T05:00:00Z', '2026-06-05T10:00:00Z', NOW()
       )
       RETURNING id`,
      [seasonId, mathId, organizerId, JSON.stringify(getTierRankingPolicy("NATIONAL"))]
    )
  ).rows[0]!.id;

  const mathPlacements = [
    { org: createdOrgs[7]!, placement: 1, score: 98 }, // NUUz
    { org: createdOrgs[2]!, placement: 2, score: 92 }, // INHA
    { org: createdOrgs[3]!, placement: 3, score: 87 }, // TUIT
    { org: createdOrgs[1]!, placement: 4, score: 82 }, // WIUT
    { org: createdOrgs[6]!, placement: 5, score: 78 }, // TDIU
    { org: createdOrgs[0]!, placement: 6, score: 74 }, // TEAM
  ];

  for (const row of mathPlacements) {
    await query(
      `INSERT INTO competition_placements (tournament_id, organization_id, team_id, placement, score)
       VALUES ($1, $2, NULL, $3, $4)`,
      [mathOlympiadId, row.org.orgId, row.placement, row.score]
    );
  }

  const mathAwards = computeNonEloTournamentAwards(
    mathPlacements.map((p) => ({ organizationId: p.org.orgId, placement: p.placement })),
    "NATIONAL"
  );
  for (const award of mathAwards) {
    await query(
      `INSERT INTO ranking_awards (
         season_id, tournament_id, discipline_id, organization_id, team_id,
         placement, points_awarded, policy_snapshot_json, awarded_by
       )
       VALUES ($1, $2, $3, $4, NULL, $5, $6, $7::jsonb, $8)
       ON CONFLICT (tournament_id, organization_id) DO NOTHING`,
      [
        seasonId,
        mathOlympiadId,
        mathId,
        award.organizationId,
        award.placement,
        award.pointsAwarded,
        JSON.stringify(award.policySnapshot),
        organizerId,
      ]
    );
  }

  // 6. Active Autumn Championship
  const autumnId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, discipline_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, scoring_mode, tier, is_rated,
         max_teams, min_roster_size, max_roster_size,
         starts_at, ends_at
       )
       VALUES (
         $1, $2, $3,
         'MARRA Autumn University Championship 2026', 'marra-autumn-championship-2026',
         'Осенний чемпионат университетов Узбекистана по футболу.',
         'O''zbekiston universitetlarining kuzgi futbol chempionati.',
         'Классические правила футбола MARRA: 3/1/0.',
         'MARRA klassik futbol qoidalari: 3/1/0.',
         'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN', 'ELO', 'LOCAL', TRUE,
         16, 5, 22,
         '2026-11-18T12:00:00Z', '2026-12-18T17:00:00Z'
       )
       RETURNING id`,
      [seasonId, footballId, organizerId]
    )
  ).rows[0]!.id;

  const autumnGroupId = (
    await query<{ id: string }>(
      `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
       VALUES ($1, 'A', 'Группа A', 2, 1)
       RETURNING id`,
      [autumnId]
    )
  ).rows[0]!.id;

  for (const org of [t0!, t1!, t2!, t3!]) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [autumnId, org.teamId, org.orgId, org.managerId, organizerId]
    );
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [autumnId, autumnGroupId, org.teamId]
    );
  }

  await query(
    `INSERT INTO matches (
       tournament_id, discipline_id, season_id, group_id,
       stage, match_type, is_rated, round_name, match_number,
       home_team_id, away_team_id, venue_id, scheduled_at, status, home_score, away_score
     )
     VALUES
       ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Тур 1', 1, $5, $6, $7, '2026-11-20T14:00:00Z', 'LIVE', 1, 1),
       ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Тур 1', 2, $8, $9, $10, '2026-11-22T13:00:00Z', 'SCHEDULED', NULL, NULL)`,
    [autumnId, footballId, seasonId, autumnGroupId, t0!.teamId, t2!.teamId, venueA, t1!.teamId, t3!.teamId, venueB]
  );

  // Pending organization application for SUPER_ADMIN queue testing
  await query(
    `INSERT INTO organization_applications (
       bank_name, short_name, bank_slug, license_number, city, website_url, description,
       applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
     )
     VALUES (
       'Samarkand State University (Dev Application)', 'SamSU', 'samsu-samarkand',
       'EDU-DEV-099', 'Samarkand', 'https://samsu-dev.example',
       'Заявка на подключение сборных команд к осеннему сезону MARRA 2026.',
       'Otabek Sultonov', 'rep.samsu@marra-dev.example', '+998 66 000 00 99',
       'Student Sports & Olympiad Lead', $1, 'PENDING'
     )`,
    [devPassHash]
  );

  console.info("[MARRA seed-dev] Development university seed completed cleanly.");
  console.info("  SUPER_ADMIN: admin@marra-dev.example         / BslDemo2026!");
  console.info("  ORGANIZER:   organizer@marra-dev.example     / BslDemo2026!");
  console.info("  ORG_MANAGER: manager.team@marra-dev.example  / BslDemo2026!");
  await closeDb();
}

main().catch((err) => {
  console.error("[MARRA seed-dev] Failed:", err);
  process.exit(1);
});
