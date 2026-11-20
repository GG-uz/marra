/**
 * STRICTLY ISOLATED DEVELOPMENT SEED SCRIPT.
 * Populates a realistic Uzbekistan interbank pilot football season for local development & QA.
 * Uses synthetic `.example` representative emails and synthetic player names — zero real PII.
 * Refuses to execute in NODE_ENV=production.
 */
import { closeDb, ensureDbReady, query } from "../src/lib/db/client";
import { hashPassword } from "../src/lib/auth/password";
import {
  completeTournamentTx,
  confirmMatchResultTx,
} from "../src/lib/db/tournament-ops";
import type { SessionUser } from "../src/types/domain";

async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_SEED !== "true"
  ) {
    console.error(
      "[BSL seed-dev] Refusing to seed demo data in production environment."
    );
    process.exit(1);
  }

  await ensureDbReady();

  const existingSeason = await query<{ id: string }>(
    "SELECT id FROM seasons WHERE slug = 'season-2026' LIMIT 1"
  );
  if (existingSeason.rows.length > 0) {
    console.info(
      "[BSL seed-dev] Development seed already present (season-2026). Skipping."
    );
    await closeDb();
    return;
  }

  const rolesRes = await query<{ id: string; code: string }>(
    "SELECT id, code FROM roles"
  );
  const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

  const footballRes = await query<{ id: string }>(
    "SELECT id FROM sports WHERE slug = 'football' LIMIT 1"
  );
  const footballId = footballRes.rows[0]!.id;

  // 1. Seed dev accounts (synthetic .example addresses)
  const devPassHash = hashPassword("BslDemo2026!");

  const adminRes = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
     VALUES ('admin@bsl-dev.example', $1, 'Rustam Karimov (Dev Admin)', 'League Commissioner', $2, TRUE, NOW())
     RETURNING id`,
    [devPassHash, roleMap.get("SUPER_ADMIN")]
  );
  const adminId = adminRes.rows[0]!.id;

  const organizerRes = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
     VALUES ('organizer@bsl-dev.example', $1, 'Sardor Alimov (Dev Organizer)', 'Head Tournament Director', $2, TRUE, NOW())
     RETURNING id`,
    [devPassHash, roleMap.get("ORGANIZER")]
  );
  const organizerId = organizerRes.rows[0]!.id;

  const organizerActor: SessionUser = {
    id: organizerId,
    email: "organizer@bsl-dev.example",
    fullName: "Sardor Alimov (Dev Organizer)",
    role: "ORGANIZER",
    bankId: null,
    bankName: null,
    bankSlug: null,
    bankStatus: null,
  };

  // 2. Seed Season 2026 & Venues in Tashkent
  const seasonRes = await query<{ id: string }>(
    `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
     VALUES ('Сезон 2026', 'season-2026', 2026, '2026-03-01T00:00:00Z', '2026-12-20T23:59:59Z', TRUE)
     RETURNING id`
  );
  const seasonId = seasonRes.rows[0]!.id;

  const venueA = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Bunyodkor Training Pitch 2', 'Tashkent', 'Chilonzor district, Tashkent', 'artificial_turf', 1200)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueB = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('JAR Corporate Arena', 'Tashkent', 'Shaykhontohur district, Tashkent', 'artificial_turf', 1800)
       RETURNING id`
    )
  ).rows[0]!.id;

  // 3. Seed 4 clearly labeled Uzbekistan Development Pilot Banks (synthetic sample entities, zero unlicensed logos)
  const sampleBanks = [
    {
      name: "Tashkent Capital Bank (Dev Sample)",
      shortName: "TCB",
      slug: "tashkent-capital-bank",
      city: "Tashkent",
      email: "manager.tcb@bsl-dev.example",
      managerName: "Dilshod Rahimov",
      teamName: "TCB United",
      shortCode: "TCB",
      color: "#E11D38",
      descRu:
        "Демо-профиль банка для тестовой среды разработки BSL. Корпоративная футбольная программа с регулярными тренировками в Ташкенте.",
      descUz:
        "BSL ishlab chiqish muhiti uchun demo bank profili. Toshkentda muntazam mashg'ulotlarga ega korporativ futbol dasturi.",
    },
    {
      name: "Silk Road Commercial Bank (Dev Sample)",
      shortName: "SRCB",
      slug: "silk-road-commercial-bank",
      city: "Tashkent",
      email: "manager.srcb@bsl-dev.example",
      managerName: "Azizbek Tursunov",
      teamName: "Silk Road FC",
      shortCode: "SRC",
      color: "#0EA5E9",
      descRu:
        "Демо-профиль коммерческого банка для проверки турнирного движка, таблиц и сезонного рейтинга BSL.",
      descUz:
        "Turnir tizimi, jadvallar va mavsumiy reytingni sinash uchun tijorat bankining demo profili.",
    },
    {
      name: "Samarkand Credit Bank (Dev Sample)",
      shortName: "SCB",
      slug: "samarkand-credit-bank",
      city: "Samarkand",
      email: "manager.scb@bsl-dev.example",
      managerName: "Bobur Mirzayev",
      teamName: "Registan XI",
      shortCode: "SCB",
      color: "#10B981",
      descRu:
        "Демо-профиль регионального банка-участника корпоративных футбольных соревнований.",
      descUz:
        "Korporativ futbol musobaqalarida ishtirok etuvchi hududiy bankning demo profili.",
    },
    {
      name: "Navoi Industrial Bank (Dev Sample)",
      shortName: "NIB",
      slug: "navoi-industrial-bank",
      city: "Navoi",
      email: "manager.nib@bsl-dev.example",
      managerName: "Jasur Normatov",
      teamName: "Navoi Lions",
      shortCode: "NIB",
      color: "#F59E0B",
      descRu:
        "Демо-профиль промышленного банка для тестирования группового этапа и серии плей-офф.",
      descUz:
        "Guruh bosqichi va pley-off seriyasini sinash uchun sanoat bankining demo profili.",
    },
  ];

  const createdBanks: {
    bankId: string;
    teamId: string;
    managerId: string;
    playerIds: string[];
    shortCode: string;
  }[] = [];

  for (const b of sampleBanks) {
    const bankRes = await query<{ id: string }>(
      `INSERT INTO banks (
         name, short_name, slug, city, description_ru, description_uz,
         status, verified_at, verified_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'VERIFIED', NOW(), $7)
       RETURNING id`,
      [b.name, b.shortName, b.slug, b.city, b.descRu, b.descUz, adminId]
    );
    const bankId = bankRes.rows[0]!.id;

    const mgrRes = await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, bank_id, is_active, email_verified_at)
       VALUES ($1, $2, $3, 'Head of Corporate Sports', $4, $5, TRUE, NOW())
       RETURNING id`,
      [b.email, devPassHash, b.managerName, roleMap.get("BANK_MANAGER"), bankId]
    );
    const managerId = mgrRes.rows[0]!.id;

    const teamRes = await query<{ id: string }>(
      `INSERT INTO teams (bank_id, sport_id, name, short_code, captain_name, primary_color, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [bankId, footballId, b.teamName, b.shortCode, b.managerName, b.color, managerId]
    );
    const teamId = teamRes.rows[0]!.id;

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
      const pRes = await query<{ id: string }>(
        `INSERT INTO players (bank_id, primary_team_id, full_name, position, jersey_number, birth_year)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          bankId,
          teamId,
          `${b.shortCode} Player ${i + 1}`,
          positions[i],
          i + 1,
          1992 + i,
        ]
      );
      const pid = pRes.rows[0]!.id;
      playerIds.push(pid);
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
         VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
        [teamId, pid, i + 1, positions[i], i === 0]
      );
    }

    createdBanks.push({
      bankId,
      teamId,
      managerId,
      playerIds,
      shortCode: b.shortCode,
    });
  }

  // 4. Tournament 1: Completed Pilot Spring Cup (demonstrates full completed standings + knockout + champion + ranking awards)
  const springRes = await query<{ id: string }>(
    `INSERT INTO tournaments (
       season_id, sport_id, organizer_id, name, slug,
       description_ru, description_uz, rules_ru, rules_uz,
       format, status, max_teams, min_roster_size, max_roster_size,
       starts_at, ends_at
     )
     VALUES (
       $1, $2, $3,
       'BSL Spring Football Cup 2026', 'bsl-spring-football-cup-2026',
       'Весенний пилотный кубок по футболу среди коммерческих банков Узбекистана.',
       'O''zbekiston tijorat banklari o''rtasidagi bahorgi pilot futbol kubogi.',
       'Групповой этап (3 очка победа, 1 ничья, 0 поражение), затем полуфиналы, матч за 3-е место и финал.',
       'Guruh bosqichi (g''alaba 3, durang 1, mag''lubiyat 0), so''ng yarim final, 3-o''rin va final.',
       'GROUP_AND_KNOCKOUT', 'ACTIVE', 8, 5, 18,
       '2026-04-10T13:00:00Z', '2026-05-15T17:00:00Z'
     )
     RETURNING id`,
    [seasonId, footballId, organizerId]
  );
  const springId = springRes.rows[0]!.id;

  const groupARes = await query<{ id: string }>(
    `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
     VALUES ($1, 'A', 'Группа A', 4, 1)
     RETURNING id`,
    [springId]
  );
  const groupAId = groupARes.rows[0]!.id;

  for (const b of createdBanks) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [springId, b.teamId, b.bankId, b.managerId, organizerId]
    );
    for (const pid of b.playerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [b.teamId, pid, springId]
      );
    }
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [springId, groupAId, b.teamId]
    );
  }

  const [t0, t1, t2, t3] = createdBanks;
  // Create & confirm 6 group matches (full round-robin among 4 teams)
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
    const mRes = await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, group_id, stage, round_name, match_number,
         home_team_id, away_team_id, venue_id, scheduled_at, status
       )
       VALUES ($1, $2, 'GROUP', $3, $4, $5, $6, $7, $8, 'SCHEDULED')
       RETURNING id`,
      [springId, groupAId, `Тур ${Math.ceil(mNum / 2)}`, mNum, home, away, venueA, dt]
    );
    await confirmMatchResultTx({
      matchId: mRes.rows[0]!.id,
      homeScore: hs,
      awayScore: as,
      actor: organizerActor,
    });
    mNum += 1;
  }

  // Create knockout stage: Final + Third Place + 2 Semifinals wired via next_match_id & loser_next_match_id
  const finalRes = await query<{ id: string }>(
    `INSERT INTO matches (
       tournament_id, stage, round_name, match_number, bracket_slot,
       home_placeholder, away_placeholder, venue_id, scheduled_at, status
     )
     VALUES ($1, 'FINAL', 'Финал', 10, 'F1', 'Победитель ПФ 1', 'Победитель ПФ 2', $2, '2026-05-15T14:00:00Z', 'SCHEDULED')
     RETURNING id`,
    [springId, venueB]
  );
  const finalId = finalRes.rows[0]!.id;

  const thirdRes = await query<{ id: string }>(
    `INSERT INTO matches (
       tournament_id, stage, round_name, match_number, bracket_slot,
       home_placeholder, away_placeholder, venue_id, scheduled_at, status
     )
     VALUES ($1, 'THIRD_PLACE', 'Матч за 3-е место', 9, 'TP1', 'Проигравший ПФ 1', 'Проигравший ПФ 2', $2, '2026-05-15T11:30:00Z', 'SCHEDULED')
     RETURNING id`,
    [springId, venueB]
  );
  const thirdId = thirdRes.rows[0]!.id;

  const sf1Res = await query<{ id: string }>(
    `INSERT INTO matches (
       tournament_id, stage, round_name, match_number, bracket_slot,
       home_team_id, away_team_id, venue_id, scheduled_at, status,
       next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
     )
     VALUES ($1, 'SEMIFINAL', 'Полуфинал 1', 7, 'SF1', $2, $3, $4, '2026-05-08T13:00:00Z', 'SCHEDULED', $5, 'HOME', $6, 'HOME')
     RETURNING id`,
    [springId, t0!.teamId, t3!.teamId, venueB, finalId, thirdId]
  );
  const sf2Res = await query<{ id: string }>(
    `INSERT INTO matches (
       tournament_id, stage, round_name, match_number, bracket_slot,
       home_team_id, away_team_id, venue_id, scheduled_at, status,
       next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
     )
     VALUES ($1, 'SEMIFINAL', 'Полуфинал 2', 8, 'SF2', $2, $3, $4, '2026-05-08T15:00:00Z', 'SCHEDULED', $5, 'AWAY', $6, 'AWAY')
     RETURNING id`,
    [springId, t1!.teamId, t2!.teamId, venueB, finalId, thirdId]
  );

  // Confirm Semifinals (auto-advances winners to Final and losers to 3rd Place)
  await confirmMatchResultTx({
    matchId: sf1Res.rows[0]!.id,
    homeScore: 2,
    awayScore: 0,
    actor: organizerActor,
  });
  await confirmMatchResultTx({
    matchId: sf2Res.rows[0]!.id,
    homeScore: 1,
    awayScore: 1,
    homePenalties: 5,
    awayPenalties: 4,
    actor: organizerActor,
  });

  // Confirm 3rd Place & Final
  await confirmMatchResultTx({
    matchId: thirdRes.rows[0]!.id,
    homeScore: 1,
    awayScore: 2,
    actor: organizerActor,
  });
  await confirmMatchResultTx({
    matchId: finalId,
    homeScore: 3,
    awayScore: 1,
    actor: organizerActor,
  });

  // Add match events for Final
  await query(
    `INSERT INTO match_events (match_id, team_id, player_id, event_type, minute, created_by)
     VALUES
       ($1, $2, $3, 'GOAL', 18, $6),
       ($1, $4, $5, 'GOAL', 39, $6),
       ($1, $2, $3, 'GOAL', 64, $6),
       ($1, $2, $3, 'PENALTY_GOAL', 81, $6)`,
    [finalId, t0!.teamId, t0!.playerIds[5], t1!.teamId, t1!.playerIds[5], organizerId]
  );

  // Officially complete Spring Cup -> generates immutable bank ranking awards (100, 70, 50, 30)
  await completeTournamentTx({
    tournamentId: springId,
    actor: organizerActor,
  });

  // 5. Tournament 2: Active Autumn Championship (Open / Active live matchday showcase)
  const autumnRes = await query<{ id: string }>(
    `INSERT INTO tournaments (
       season_id, sport_id, organizer_id, name, slug,
       description_ru, description_uz, rules_ru, rules_uz,
       format, status, max_teams, min_roster_size, max_roster_size,
       starts_at, ends_at
     )
     VALUES (
       $1, $2, $3,
       'BSL Autumn Interbank Championship 2026', 'bsl-autumn-championship-2026',
       'Осенний чемпионат банков Узбекистана по футболу. Идёт групповой этап и открыта регистрация на дополнительные слоты.',
       'O''zbekiston banklarining kuzgi futbol chempionati. Guruh bosqichi davom etmoqda.',
       'Классические правила футбола BSL: 3 очка за победу, 1 за ничью, 0 за поражение. Топ-2 выходят в плей-офф.',
       'BSL klassik futbol qoidalari: g''alaba 3, durang 1, mag''lubiyat 0. Eng yaxshi 2 jamoa pley-offga chiqadi.',
       'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN', 16, 5, 22,
       '2026-11-18T12:00:00Z', '2026-12-18T17:00:00Z'
     )
     RETURNING id`,
    [seasonId, footballId, organizerId]
  );
  const autumnId = autumnRes.rows[0]!.id;

  const autumnGroupId = (
    await query<{ id: string }>(
      `INSERT INTO tournament_groups (tournament_id, code, name, advancing_count, display_order)
       VALUES ($1, 'A', 'Группа A', 2, 1)
       RETURNING id`,
      [autumnId]
    )
  ).rows[0]!.id;

  for (const b of createdBanks) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [autumnId, b.teamId, b.bankId, b.managerId, organizerId]
    );
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [autumnId, autumnGroupId, b.teamId]
    );
  }

  // One LIVE organizer-controlled match + one upcoming scheduled match
  await query(
    `INSERT INTO matches (
       tournament_id, group_id, stage, round_name, match_number,
       home_team_id, away_team_id, venue_id, scheduled_at, status, home_score, away_score
     )
     VALUES
       ($1, $2, 'GROUP', 'Тур 1', 1, $3, $4, $5, '2026-11-20T14:00:00Z', 'LIVE', 1, 1),
       ($1, $2, 'GROUP', 'Тур 1', 2, $6, $7, $8, '2026-11-22T13:00:00Z', 'SCHEDULED', NULL, NULL)`,
    [autumnId, autumnGroupId, t0!.teamId, t2!.teamId, venueA, t1!.teamId, t3!.teamId, venueB]
  );

  // One pending bank verification application for SUPER_ADMIN queue testing
  await query(
    `INSERT INTO bank_applications (
       bank_name, short_name, bank_slug, license_number, city, website_url, description,
       applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
     )
     VALUES (
       'Bukhara Digital Bank (Dev Application)', 'BDB', 'bukhara-digital-bank',
       'CBU-DEV-099', 'Bukhara', 'https://bdb-dev.example',
       'Заявка на подключение футбольной команды к осеннему сезону BSL 2026.',
       'Otabek Sultonov', 'rep.bdb@bsl-dev.example', '+998 71 000 00 99',
       'HR & Corporate Culture Lead', $1, 'PENDING'
     )`,
    [devPassHash]
  );

  console.info("[BSL seed-dev] Development seed completed cleanly.");
  console.info("  SUPER_ADMIN:  admin@bsl-dev.example / BslDemo2026!");
  console.info("  ORGANIZER:    organizer@bsl-dev.example / BslDemo2026!");
  console.info("  BANK_MANAGER: manager.tcb@bsl-dev.example / BslDemo2026!");
  await closeDb();
}

main().catch((err) => {
  console.error("[BSL seed-dev] Failed:", err);
  process.exit(1);
});
