/**
 * STRICTLY ISOLATED EXECUTIVE & BANK DEMO DATASET SEEDER.
 *
 * Isolation & Safety Guarantees:
 * - Targets `.data/bsl-demo-pg` by default (never `.data/bsl-pg` and never a production DB).
 * - Refuses to execute when NODE_ENV === "production" or when DATABASE_URL is configured,
 *   unless ALLOW_DEMO_SEED=true is explicitly set.
 * - Uses ONLY fictional banks clearly labeled "(Демо)", synthetic player names, and `.example`
 *   demo credentials. Zero real employee personal data and zero real bank logos.
 *
 * Usage:
 *   npm run demo:seed          # idempotent seed of .data/bsl-demo-pg
 *   npm run demo:reset         # wipe & rebuild fresh demo dataset in ~3s
 */
import fs from "node:fs";
import path from "node:path";
import { closeDb, ensureDbReady, query } from "../src/lib/db/client";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
} from "../src/lib/auth/password";
import {
  completeTournamentTx,
  confirmMatchResultTx,
} from "../src/lib/db/tournament-ops";
import type { SessionUser } from "../src/types/domain";

const DEFAULT_DEMO_PG_DIR = ".data/bsl-demo-pg";
const DEFAULT_DEMO_UPLOADS_DIR = ".data/demo-uploads";
const DEFAULT_DEMO_MAIL_DIR = ".data/demo-mail-sink";

interface DemoBankSpec {
  name: string;
  shortName: string;
  slug: string;
  licenseNumber: string;
  city: string;
  email: string;
  managerName: string;
  teamName: string;
  shortCode: string;
  color: string;
  descRu: string;
  descUz: string;
  players: {
    name: string;
    position: "GOALKEEPER" | "DEFENDER" | "MIDFIELDER" | "FORWARD";
    jersey: number;
    birthYear: number;
  }[];
}

const DEMO_BANKS: DemoBankSpec[] = [
  {
    name: "Tashkent Capital Bank (Демо)",
    shortName: "TCB",
    slug: "tashkent-capital-bank-demo",
    licenseNumber: "DEMO-CBU-001",
    city: "Ташкент",
    email: "manager.tcb@bsl-demo.example",
    managerName: "Дилшод Рахимов (Демо)",
    teamName: "TCB United",
    shortCode: "TCB",
    color: "#E11D38",
    descRu:
      "Демонстрационный профиль вымышленного банка для презентации Bank Sports League. Регулярная корпоративная футбольная секция в Ташкенте.",
    descUz:
      "Bank Sports League taqdimoti uchun sun'iy bank demo profili. Toshkentdagi muntazam korporativ futbol jamoasi.",
    players: [
      { name: "Тимур Алиев (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 1991 },
      { name: "Даврон Саидов (Демо)", position: "DEFENDER", jersey: 4, birthYear: 1993 },
      { name: "Азиз Каримов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 1994 },
      { name: "Фаррух Усманов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 1995 },
      { name: "Шерзод Расулов (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 1992 },
      { name: "Жамшид Назиров (Демо)", position: "FORWARD", jersey: 9, birthYear: 1996 },
      { name: "Бахтиёр Исмоилов (Демо)", position: "FORWARD", jersey: 10, birthYear: 1994 },
    ],
  },
  {
    name: "Silk Road Commercial Bank (Демо)",
    shortName: "SRCB",
    slug: "silk-road-commercial-bank-demo",
    licenseNumber: "DEMO-CBU-002",
    city: "Ташкент",
    email: "manager.srcb@bsl-demo.example",
    managerName: "Азизбек Турсунов (Демо)",
    teamName: "Silk Road FC",
    shortCode: "SRC",
    color: "#0EA5E9",
    descRu:
      "Демонстрационный профиль коммерческого банка с активной HR-программой корпоративного спорта и межфилиальными отборами.",
    descUz:
      "Faol korporativ sport HR dasturiga ega tijorat bankining sun'iy demo profili.",
    players: [
      { name: "Санжар Хакимов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 1990 },
      { name: "Улугбек Содиков (Демо)", position: "DEFENDER", jersey: 2, birthYear: 1993 },
      { name: "Нодир Юлдашев (Демо)", position: "DEFENDER", jersey: 6, birthYear: 1995 },
      { name: "Ислом Кодиров (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 1994 },
      { name: "Бехзод Махмудов (Демо)", position: "MIDFIELDER", jersey: 11, birthYear: 1997 },
      { name: "Сардор Абдуллаев (Демо)", position: "FORWARD", jersey: 9, birthYear: 1995 },
      { name: "Достон Эргашев (Демо)", position: "FORWARD", jersey: 14, birthYear: 1996 },
    ],
  },
  {
    name: "Samarkand Credit Bank (Демо)",
    shortName: "SCB",
    slug: "samarkand-credit-bank-demo",
    licenseNumber: "DEMO-CBU-003",
    city: "Самарканд",
    email: "manager.scb@bsl-demo.example",
    managerName: "Бобур Мирзаев (Демо)",
    teamName: "Registan XI",
    shortCode: "SCB",
    color: "#10B981",
    descRu:
      "Демонстрационный профиль регионального банка, представляющего Самарканд в межбанковских турнирах BSL.",
    descUz:
      "BSL banklararo turnirlarida Samarqandni namoyon etuvchi hududiy bank demo profili.",
    players: [
      { name: "Рустам Холматов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 1992 },
      { name: "Олимжон Зокиров (Демо)", position: "DEFENDER", jersey: 3, birthYear: 1994 },
      { name: "Муроджон Хасанов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 1993 },
      { name: "Камолиддин Азизов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 1995 },
      { name: "Жахонгир Муминов (Демо)", position: "MIDFIELDER", jersey: 10, birthYear: 1996 },
      { name: "Акмал Шарипов (Демо)", position: "FORWARD", jersey: 9, birthYear: 1994 },
      { name: "Шохрух Ботиров (Демо)", position: "FORWARD", jersey: 17, birthYear: 1998 },
    ],
  },
  {
    name: "Navoi Industrial Bank (Демо)",
    shortName: "NIB",
    slug: "navoi-industrial-bank-demo",
    licenseNumber: "DEMO-CBU-004",
    city: "Навои",
    email: "manager.nib@bsl-demo.example",
    managerName: "Жасур Норматов (Демо)",
    teamName: "Navoi Lions",
    shortCode: "NIB",
    color: "#F59E0B",
    descRu:
      "Демонстрационный профиль промышленного банка — участника весеннего кубка и соискателя на осенний турнир 2026.",
    descUz:
      "Bahorgi kubok ishtirokchisi va kuzgi turnirga ariza topshirgan sanoat banki demo profili.",
    players: [
      { name: "Анвар Тожиев (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 1991 },
      { name: "Элдор Рахмонов (Демо)", position: "DEFENDER", jersey: 4, birthYear: 1995 },
      { name: "Зафар Кудратов (Демо)", position: "DEFENDER", jersey: 6, birthYear: 1993 },
      { name: "Мирзохид Пулатов (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 1996 },
      { name: "Умид Сафаров (Демо)", position: "MIDFIELDER", jersey: 12, birthYear: 1994 },
      { name: "Искандар Джураев (Демо)", position: "FORWARD", jersey: 9, birthYear: 1997 },
      { name: "Отабек Якубов (Демо)", position: "FORWARD", jersey: 19, birthYear: 1998 },
    ],
  },
];

async function main() {
  const isReset = process.argv.includes("--reset");

  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEMO_SEED !== "true"
  ) {
    console.error(
      "[BSL demo:seed] Refusing to seed demo data when NODE_ENV=production."
    );
    process.exit(1);
  }

  if (process.env.DATABASE_URL?.trim() && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error(
      "[BSL demo:seed] Refusing to seed demo data against external DATABASE_URL. Unset DATABASE_URL to use isolated .data/bsl-demo-pg."
    );
    process.exit(1);
  }

  // Always isolate demo storage into .data/bsl-demo-pg unless explicitly overridden
  const demoPgDir = process.env.BSL_PGLITE_DIR?.trim() || DEFAULT_DEMO_PG_DIR;
  process.env.BSL_PGLITE_DIR = demoPgDir;

  if (isReset && !process.env.DATABASE_URL?.trim() && demoPgDir !== "memory://") {
    const resolvedPg = path.isAbsolute(demoPgDir)
      ? demoPgDir
      : path.join(process.cwd(), demoPgDir);
    const resolvedUploads = path.join(process.cwd(), DEFAULT_DEMO_UPLOADS_DIR);
    const resolvedMail = path.join(process.cwd(), DEFAULT_DEMO_MAIL_DIR);
    fs.rmSync(resolvedPg, { recursive: true, force: true });
    fs.rmSync(resolvedUploads, { recursive: true, force: true });
    fs.rmSync(resolvedMail, { recursive: true, force: true });
    console.info(`[BSL demo:reset] Cleared isolated demo directory: ${demoPgDir}`);
  }

  await ensureDbReady();

  const existingSeason = await query<{ id: string }>(
    "SELECT id FROM seasons WHERE slug = 'demo-season-2026' LIMIT 1"
  );
  if (existingSeason.rows.length > 0) {
    const requiredEmails = [
      "admin@bsl-demo.example",
      "organizer@bsl-demo.example",
      "manager.tcb@bsl-demo.example",
      "manager.nib@bsl-demo.example",
    ];
    const activeAccounts = await query<{ email: string }>(
      `SELECT LOWER(email) AS email FROM users
       WHERE LOWER(email) = ANY($1::text[]) AND is_active = TRUE`,
      [requiredEmails]
    );
    if (activeAccounts.rows.length === requiredEmails.length) {
      console.info(
        `[BSL demo:seed] Isolated demo dataset and all ${requiredEmails.length} demo accounts verified in ${demoPgDir}. Use 'npm run demo:reset' to rebuild cleanly.`
      );
      await closeDb();
      return;
    }

    console.warn(
      `[BSL demo:seed] Incomplete demo accounts detected (${activeAccounts.rows.length}/${requiredEmails.length}). Rebuilding ${demoPgDir} cleanly...`
    );
    await closeDb();
    if (demoPgDir !== "memory://") {
      const resolvedPg = path.isAbsolute(demoPgDir)
        ? demoPgDir
        : path.join(process.cwd(), demoPgDir);
      fs.rmSync(resolvedPg, { recursive: true, force: true });
    }
    await ensureDbReady();
  }

  const rolesRes = await query<{ id: string; code: string }>(
    "SELECT id, code FROM roles"
  );
  const roleMap = new Map(rolesRes.rows.map((r) => [r.code, r.id]));

  const footballId = (
    await query<{ id: string }>(
      "SELECT id FROM sports WHERE slug = 'football' LIMIT 1"
    )
  ).rows[0]!.id;

  const demoPassHash = hashPassword(
    process.env.DEMO_USER_PASSWORD?.trim() || "BslDemo2026!"
  );

  // 1. Demo governance accounts (.example addresses only)
  const adminId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('admin@bsl-demo.example', $1, 'Рустам Каримов (Демо-админ)', 'Комиссар лиги BSL', $2, TRUE, NOW())
       RETURNING id`,
      [demoPassHash, roleMap.get("SUPER_ADMIN")]
    )
  ).rows[0]!.id;

  const organizerId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('organizer@bsl-demo.example', $1, 'Сардор Алимов (Демо-организатор)', 'Директор турниров BSL', $2, TRUE, NOW())
       RETURNING id`,
      [demoPassHash, roleMap.get("ORGANIZER")]
    )
  ).rows[0]!.id;

  const organizerActor: SessionUser = {
    id: organizerId,
    email: "organizer@bsl-demo.example",
    fullName: "Сардор Алимов (Демо-организатор)",
    role: "ORGANIZER",
    bankId: null,
    bankName: null,
    bankSlug: null,
    bankStatus: null,
  };

  // 2. Demo Season 2026 & Tashkent Venues
  const seasonId = (
    await query<{ id: string }>(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('Сезон 2026 (Демо)', 'demo-season-2026', 2026, '2026-03-01T00:00:00Z', '2026-12-20T23:59:59Z', TRUE)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueA = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Арена «Бунёдкор» — Поле 2 (Демо)', 'Ташкент', 'Чиланзарский район, Ташкент', 'artificial_turf', 1200)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueB = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Стадион «ЖАР» Корпоративный (Демо)', 'Ташкент', 'Шайхантахурский район, Ташкент', 'artificial_turf', 1800)
       RETURNING id`
    )
  ).rows[0]!.id;

  // 3. Seed 4 fictional verified banks, teams, and 28 synthetic players
  const createdBanks: {
    bankId: string;
    teamId: string;
    managerId: string;
    playerIds: string[];
    shortCode: string;
  }[] = [];

  for (const b of DEMO_BANKS) {
    const bankId = (
      await query<{ id: string }>(
        `INSERT INTO banks (
           name, short_name, slug, license_number, city,
           description_ru, description_uz, status, verified_at, verified_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'VERIFIED', NOW(), $8)
         RETURNING id`,
        [
          b.name,
          b.shortName,
          b.slug,
          b.licenseNumber,
          b.city,
          b.descRu,
          b.descUz,
          adminId,
        ]
      )
    ).rows[0]!.id;

    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, job_title, role_id, bank_id, is_active, email_verified_at)
         VALUES ($1, $2, $3, 'Координатор корпоративного спорта', $4, $5, TRUE, NOW())
         RETURNING id`,
        [b.email, demoPassHash, b.managerName, roleMap.get("BANK_MANAGER"), bankId]
      )
    ).rows[0]!.id;

    const teamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (bank_id, sport_id, name, short_code, captain_name, primary_color, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [bankId, footballId, b.teamName, b.shortCode, b.players[4]!.name, b.color, managerId]
      )
    ).rows[0]!.id;

    const playerIds: string[] = [];
    for (let i = 0; i < b.players.length; i += 1) {
      const p = b.players[i]!;
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (bank_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [bankId, teamId, p.name, p.position, p.jersey, p.birthYear]
        )
      ).rows[0]!.id;
      playerIds.push(pid);
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
         VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
        [teamId, pid, p.jersey, p.position, i === 4]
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

  const [t0, t1, t2, t3] = createdBanks;

  // 4. Tournament 1 (COMPLETED): BSL Spring Football Cup 2026 (Демо)
  const springId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, sport_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, max_teams, min_roster_size, max_roster_size,
         starts_at, ends_at
       )
       VALUES (
         $1, $2, $3,
         'BSL Spring Football Cup 2026 (Демо)', 'bsl-spring-football-cup-2026-demo',
         'Завершённый весенний демонстрационный кубок среди 4 вымышленных банков: групповой этап, полуфиналы с серией пенальти, матч за 3-е место, финал и официальный рейтинг сезона.',
         '4 ta sinov banki o''rtasidagi yakunlangan bahorgi demo kubok: guruh bosqichi, penaltilar seriyali yarim finallar, 3-o''rin o''yini, final va rasmiy mavsumiy reyting.',
         'Групповой этап (3 очка победа, 1 ничья, 0 поражение), затем полуфиналы, матч за 3-е место и финал. В плей-офф ничья решается серией пенальти. Рейтинг сезона: 100 / 70 / 50 / 30 / 10.',
         'Guruh bosqichi (g''alaba 3, durang 1, mag''lubiyat 0), so''ng yarim final, 3-o''rin va final. Pley-offda durang penaltilar seriyasida hal qilinadi. Reyting: 100 / 70 / 50 / 30 / 10.',
         'GROUP_AND_KNOCKOUT', 'ACTIVE', 8, 5, 18,
         '2026-04-10T13:00:00Z', '2026-05-15T17:00:00Z'
       )
       RETURNING id`,
      [seasonId, footballId, organizerId]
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
           tournament_id, group_id, stage, round_name, match_number,
           home_team_id, away_team_id, venue_id, scheduled_at, status
         )
         VALUES ($1, $2, 'GROUP', $3, $4, $5, $6, $7, $8, 'SCHEDULED')
         RETURNING id`,
        [springId, groupAId, `Тур ${Math.ceil(mNum / 2)}`, mNum, home, away, venueA, dt]
      )
    ).rows[0]!.id;

    await confirmMatchResultTx({
      matchId: mid,
      homeScore: hs,
      awayScore: as,
      actor: organizerActor,
    });
    mNum += 1;
  }

  const finalId = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, stage, round_name, match_number, bracket_slot,
         home_placeholder, away_placeholder, venue_id, scheduled_at, status
       )
       VALUES ($1, 'FINAL', 'Финал', 10, 'F1', 'Победитель ПФ 1', 'Победитель ПФ 2', $2, '2026-05-15T14:00:00Z', 'SCHEDULED')
       RETURNING id`,
      [springId, venueB]
    )
  ).rows[0]!.id;

  const thirdId = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, stage, round_name, match_number, bracket_slot,
         home_placeholder, away_placeholder, venue_id, scheduled_at, status
       )
       VALUES ($1, 'THIRD_PLACE', 'Матч за 3-е место', 9, 'TP1', 'Проигравший ПФ 1', 'Проигравший ПФ 2', $2, '2026-05-15T11:30:00Z', 'SCHEDULED')
       RETURNING id`,
      [springId, venueB]
    )
  ).rows[0]!.id;

  const sf1Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, stage, round_name, match_number, bracket_slot,
         home_team_id, away_team_id, venue_id, scheduled_at, status,
         next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
       )
       VALUES ($1, 'SEMIFINAL', 'Полуфинал 1', 7, 'SF1', $2, $3, $4, '2026-05-08T13:00:00Z', 'SCHEDULED', $5, 'HOME', $6, 'HOME')
       RETURNING id`,
      [springId, t0!.teamId, t3!.teamId, venueB, finalId, thirdId]
    )
  ).rows[0]!.id;

  const sf2Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, stage, round_name, match_number, bracket_slot,
         home_team_id, away_team_id, venue_id, scheduled_at, status,
         next_match_id, next_match_slot, loser_next_match_id, loser_next_match_slot
       )
       VALUES ($1, 'SEMIFINAL', 'Полуфинал 2', 8, 'SF2', $2, $3, $4, '2026-05-08T15:00:00Z', 'SCHEDULED', $5, 'AWAY', $6, 'AWAY')
       RETURNING id`,
      [springId, t1!.teamId, t2!.teamId, venueB, finalId, thirdId]
    )
  ).rows[0]!.id;

  await confirmMatchResultTx({
    matchId: sf1Id,
    homeScore: 2,
    awayScore: 0,
    actor: organizerActor,
  });
  await confirmMatchResultTx({
    matchId: sf2Id,
    homeScore: 1,
    awayScore: 1,
    homePenalties: 5,
    awayPenalties: 4,
    actor: organizerActor,
  });
  await confirmMatchResultTx({
    matchId: thirdId,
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

  // Rich match events for Final protocol demonstration
  await query(
    `INSERT INTO match_events (match_id, team_id, player_id, event_type, minute, note, created_by)
     VALUES
       ($1, $2, $3, 'GOAL', 18, 'Удар в дальний угол после углового', $8),
       ($1, $4, $5, 'GOAL', 39, 'Контратака по правому флангу', $8),
       ($1, $4, $6, 'YELLOW_CARD', 52, 'Тактический фол в центре поля', $8),
       ($1, $2, $7, 'ASSIST', 64, 'Передача вразрез на выход 1 на 1', $8),
       ($1, $2, $3, 'GOAL', 64, NULL, $8),
       ($1, $2, $3, 'PENALTY_GOAL', 81, 'Реализованный пенальти', $8)`,
    [
      finalId,
      t0!.teamId,
      t0!.playerIds[5],
      t1!.teamId,
      t1!.playerIds[5],
      t1!.playerIds[2],
      t0!.playerIds[4],
      organizerId,
    ]
  );

  await completeTournamentTx({
    tournamentId: springId,
    actor: organizerActor,
  });

  // 5. Tournament 2 (REGISTRATION_OPEN / LIVE SHOWCASE): BSL Autumn Interbank Cup 2026 (Демо)
  const autumnId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, sport_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, max_teams, min_roster_size, max_roster_size,
         starts_at, ends_at
       )
       VALUES (
         $1, $2, $3,
         'BSL Autumn Interbank Cup 2026 (Демо)', 'bsl-autumn-interbank-cup-2026-demo',
         'Текущий осенний демонстрационный турнир: идёт групповой этап, открыта регистрация на свободные слоты, доступна живая демонстрация заявок и LIVE-матча.',
         'Joriy kuzgi demo turnir: guruh bosqichi davom etmoqda, bo''sh o''rinlar uchun ro''yxatdan o''tish ochiq, arizalar va LIVE-o''yinni jonli ko''rsatish mumkin.',
         'Классический регламент пилотного сезона BSL (футбол): 3 очка за победу, 1 за ничью, 0 за поражение. Топ-2 выходят в финал.',
         'BSL pilot mavsumining klassik futbol reglamenti: g''alaba 3, durang 1, mag''lubiyat 0. Eng yaxshi 2 jamoa finalga chiqadi.',
         'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN', 8, 5, 18,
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

  // Approve first 3 banks; keep Bank 4 (Navoi Lions) PENDING for live Organizer Approval / Bank Withdraw demo!
  for (const b of [t0!, t1!, t2!]) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [autumnId, b.teamId, b.bankId, b.managerId, organizerId]
    );
    for (const pid of b.playerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [b.teamId, pid, autumnId]
      );
    }
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [autumnId, autumnGroupId, b.teamId]
    );
  }

  // Bank 4 submits a PENDING entry for live demo in Organizer & Bank Manager dashboards
  await query(
    `INSERT INTO tournament_entries (tournament_id, team_id, bank_id, submitted_by, status)
     VALUES ($1, $2, $3, $4, 'PENDING')`,
    [autumnId, t3!.teamId, t3!.bankId, t3!.managerId]
  );
  for (const pid of t3!.playerIds) {
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
       VALUES ($1, $2, $3, 'ACTIVE')`,
      [t3!.teamId, pid, autumnId]
    );
  }

  // Match 1 completed, Match 2 LIVE, Match 3 SCHEDULED
  const autumnM1Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, group_id, stage, round_name, match_number,
         home_team_id, away_team_id, venue_id, scheduled_at, status
       )
       VALUES ($1, $2, 'GROUP', 'Тур 1', 1, $3, $4, $5, '2026-11-18T13:00:00Z', 'SCHEDULED')
       RETURNING id`,
      [autumnId, autumnGroupId, t0!.teamId, t1!.teamId, venueA]
    )
  ).rows[0]!.id;

  await confirmMatchResultTx({
    matchId: autumnM1Id,
    homeScore: 2,
    awayScore: 0,
    actor: organizerActor,
  });

  await query(
    `INSERT INTO matches (
       tournament_id, group_id, stage, round_name, match_number,
       home_team_id, away_team_id, venue_id, scheduled_at, status, home_score, away_score
     )
     VALUES
       ($1, $2, 'GROUP', 'Тур 2', 2, $3, $4, $5, '2026-11-20T14:00:00Z', 'LIVE', 1, 1),
       ($1, $2, 'GROUP', 'Тур 3', 3, $6, $4, $7, '2026-11-24T13:00:00Z', 'SCHEDULED', NULL, NULL)`,
    [autumnId, autumnGroupId, t0!.teamId, t2!.teamId, venueA, t1!.teamId, venueB]
  );

  // 6. Pending Bank Verification Application + Active Invitation for /admin demo
  await query(
    `INSERT INTO bank_applications (
       bank_name, short_name, bank_slug, license_number, city, website_url, description,
       applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status
     )
     VALUES (
       'Bukhara Digital Bank (Демо-заявка)', 'BDB', 'bukhara-digital-bank-demo',
       'DEMO-CBU-005', 'Бухара', 'https://bdb-demo.example',
       'Демонстрационная заявка нового банка на подключение к пилотному сезону BSL 2026.',
       'Отабек Султанов (Демо)', 'rep.bdb@bsl-demo.example', '+998 71 000 00 99',
       'Руководитель направления корпоративной культуры', $1, 'PENDING'
     )`,
    [demoPassHash]
  );

  await query(
    `INSERT INTO invitations (email, full_name, role_id, token_hash, invited_by, expires_at)
     VALUES ('coord.new@bsl-demo.example', 'Мурат Касимов (Демо-приглашение)', $1, $2, $3, NOW() + INTERVAL '7 days')`,
    [roleMap.get("ORGANIZER"), hashToken(generateSecureToken(24)), adminId]
  );

  console.info("======================================================================");
  console.info(`[BSL demo:seed] Isolated demo dataset ready at: ${demoPgDir}`);
  console.info("  SUPER_ADMIN:   admin@bsl-demo.example        / BslDemo2026!");
  console.info("  ORGANIZER:     organizer@bsl-demo.example    / BslDemo2026!");
  console.info("  BANK_MANAGER:  manager.tcb@bsl-demo.example  / BslDemo2026! (TCB United)");
  console.info("  BANK_MANAGER:  manager.nib@bsl-demo.example  / BslDemo2026! (Pending entry)");
  console.info("======================================================================");

  await closeDb();
}

main().catch((err) => {
  console.error("[BSL demo:seed] Failed:", err);
  process.exit(1);
});
