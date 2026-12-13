/**
 * STRICTLY ISOLATED MARRA DEMO DATASET SEEDER (Universities: Sports + Academics).
 *
 * Isolation & Safety Guarantees:
 * - Targets `.data/bsl-demo-pg` by default (never `.data/bsl-pg` and never a production DB).
 * - Refuses to execute when NODE_ENV === "production" or when DATABASE_URL is configured,
 *   unless ALLOW_DEMO_SEED=true is explicitly set.
 * - Uses synthetic player names and `.example` demo credentials. Zero real personal data.
 *
 * Usage:
 *   npm run demo:seed          # idempotent seed of .data/bsl-demo-pg
 *   npm run demo:reset         # wipe & rebuild fresh demo dataset
 */
import fs from "node:fs";
import path from "node:path";
import { closeDb, ensureDbReady, query, withTenantTransaction } from "../src/lib/db/client";
import {
  generateSecureToken,
  hashPassword,
  hashToken,
} from "../src/lib/auth/password";
import {
  completeTournamentTx,
  confirmMatchResultTx,
  ensureLeagueTableTx,
} from "../src/lib/db/tournament-ops";
import {
  computeNonEloTournamentAwards,
  getTierRankingPolicy,
} from "../src/lib/domain/non-elo-engine";
import { demoPasswordLabel, resolveDemoPassword } from "./demo-password";
import { START_RATING } from "../src/lib/domain/elo-engine";

/** Demo table below is on the old 1000-start scale; see the rating insert. */
const DEMO_RATING_STRETCH = 4;
import type { SessionUser } from "../src/types/domain";

const DEFAULT_DEMO_PG_DIR = ".data/bsl-demo-pg";

const DEFAULT_DEMO_UPLOADS_DIR = ".data/demo-uploads";
const DEFAULT_DEMO_MAIL_DIR = ".data/demo-mail-sink";

interface DemoUniversitySpec {
  name: string;
  shortName: string;
  slug: string;
  city: string;
  email: string;
  managerName: string;
  teamName: string;
  shortCode: string;
  color: string;
  descRu: string;
  descUz: string;
  ratings: {
    football: { ratingM: number; events: number; w: number; d: number; l: number };
    volleyball: { ratingM: number; events: number; w: number; d: number; l: number };
    chess: { ratingM: number; events: number; w: number; d: number; l: number };
    mathematics: { ratingM: number; events: number };
    itAlgorithms: { ratingM: number; events: number };
  };
  players: {
    name: string;
    position: "GOALKEEPER" | "DEFENDER" | "MIDFIELDER" | "FORWARD";
    jersey: number;
    birthYear: number;
  }[];
}

const DEMO_UNIVERSITIES: DemoUniversitySpec[] = [
  {
    name: "TEAM University",
    shortName: "TEAM",
    slug: "team-university",
    city: "Ташкент",
    email: "manager.team@marra-demo.example",
    managerName: "Дилшод Рахимов (Демо)",
    teamName: "TEAM Wolves",
    shortCode: "TEAM",
    color: "#E11D38",
    descRu:
      "Предпринимательский университет в Ташкенте с сильными сборными по футболу, волейболу и академическому программированию.",
    descUz:
      "Toshkentdagi tadbirkorlik universiteti: futbol, voleybol va algoritmik dasturlash bo'yicha yetakchi terma jamoalar.",
    ratings: {
      football: { ratingM: 1265, events: 8, w: 6, d: 1, l: 1 },
      volleyball: { ratingM: 1180, events: 6, w: 4, d: 0, l: 2 },
      chess: { ratingM: 1140, events: 5, w: 3, d: 1, l: 1 },
      mathematics: { ratingM: 1150, events: 2 },
      itAlgorithms: { ratingM: 1250, events: 2 },
    },
    players: [
      { name: "Тимур Алиев (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Даврон Саидов (Демо)", position: "DEFENDER", jersey: 4, birthYear: 2004 },
      { name: "Азиз Каримов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 2004 },
      { name: "Фаррух Усманов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 2005 },
      { name: "Шерзод Расулов (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2003 },
      { name: "Жамшид Назиров (Демо)", position: "FORWARD", jersey: 9, birthYear: 2005 },
      { name: "Бахтиёр Исмоилов (Демо)", position: "FORWARD", jersey: 10, birthYear: 2004 },
    ],
  },
  {
    name: "Westminster International University in Tashkent",
    shortName: "WIUT",
    slug: "wiut-tashkent",
    city: "Ташкент",
    email: "manager.wiut@marra-demo.example",
    managerName: "Азизбек Турсунов (Демо)",
    teamName: "WIUT Lions",
    shortCode: "WIUT",
    color: "#0EA5E9",
    descRu:
      "Международный Вестминстерский университет в Ташкенте — регулярный призёр межуниверситетских турниров по спорту и аналитике.",
    descUz:
      "Toshkentdagi Xalqaro Vestminster universiteti — sport va akademik musobaqalar muntazam sovrindori.",
    ratings: {
      football: { ratingM: 1220, events: 8, w: 5, d: 2, l: 1 },
      volleyball: { ratingM: 1240, events: 7, w: 6, d: 0, l: 1 },
      chess: { ratingM: 1195, events: 6, w: 4, d: 1, l: 1 },
      mathematics: { ratingM: 1210, events: 2 },
      itAlgorithms: { ratingM: 1150, events: 2 },
    },
    players: [
      { name: "Санжар Хакимов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Улугбек Содиков (Демо)", position: "DEFENDER", jersey: 2, birthYear: 2004 },
      { name: "Нодир Юлдашев (Демо)", position: "DEFENDER", jersey: 6, birthYear: 2005 },
      { name: "Ислом Кодиров (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2004 },
      { name: "Бехзод Махмудов (Демо)", position: "MIDFIELDER", jersey: 11, birthYear: 2005 },
      { name: "Сардор Абдуллаев (Демо)", position: "FORWARD", jersey: 9, birthYear: 2004 },
      { name: "Достон Эргашев (Демо)", position: "FORWARD", jersey: 14, birthYear: 2005 },
    ],
  },
  {
    name: "Inha University in Tashkent",
    shortName: "INHA",
    slug: "inha-tashkent",
    city: "Ташкент",
    email: "manager.inha@marra-demo.example",
    managerName: "Бобур Мирзаев (Демо)",
    teamName: "INHA Falcons",
    shortCode: "INHA",
    color: "#2563EB",
    descRu:
      "Университет Инха в Ташкенте — фаворит олимпиад по алгоритмам и математике с активной спортивной программой.",
    descUz:
      "Toshkentdagi Inha universiteti — algoritmlar va matematika olimpiadalari favoriti.",
    ratings: {
      football: { ratingM: 1155, events: 7, w: 4, d: 1, l: 2 },
      volleyball: { ratingM: 1110, events: 5, w: 3, d: 0, l: 2 },
      chess: { ratingM: 1290, events: 7, w: 6, d: 1, l: 0 },
      mathematics: { ratingM: 1320, events: 2 },
      itAlgorithms: { ratingM: 1410, events: 2 },
    },
    players: [
      { name: "Рустам Холматов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Олимжон Зокиров (Демо)", position: "DEFENDER", jersey: 3, birthYear: 2004 },
      { name: "Муроджон Хасанов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 2004 },
      { name: "Камолиддин Азизов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 2005 },
      { name: "Жахонгир Муминов (Демо)", position: "MIDFIELDER", jersey: 10, birthYear: 2005 },
      { name: "Акмал Шарипов (Демо)", position: "FORWARD", jersey: 9, birthYear: 2004 },
      { name: "Шохрух Ботиров (Демо)", position: "FORWARD", jersey: 17, birthYear: 2006 },
    ],
  },
  {
    name: "Tashkent University of Information Technologies",
    shortName: "TUIT",
    slug: "tuit-tashkent",
    city: "Ташкент",
    email: "manager.tuit@marra-demo.example",
    managerName: "Жасур Норматов (Демо)",
    teamName: "TUIT Cyber",
    shortCode: "TUIT",
    color: "#10B981",
    descRu:
      "Ташкентский университет информационных технологий имени Мухаммада ал-Хоразмий — многопрофильный участник спортивных и IT-турниров.",
    descUz:
      "Muhammad al-Xorazmiy nomidagi TATU — sport va IT musobaqalarining faol ishtirokchisi.",
    ratings: {
      football: { ratingM: 1115, events: 7, w: 3, d: 2, l: 2 },
      volleyball: { ratingM: 1090, events: 5, w: 3, d: 0, l: 2 },
      chess: { ratingM: 1230, events: 6, w: 5, d: 0, l: 1 },
      mathematics: { ratingM: 1260, events: 2 },
      itAlgorithms: { ratingM: 1350, events: 2 },
    },
    players: [
      { name: "Анвар Тожиев (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Элдор Рахмонов (Демо)", position: "DEFENDER", jersey: 4, birthYear: 2005 },
      { name: "Зафар Кудратов (Демо)", position: "DEFENDER", jersey: 6, birthYear: 2004 },
      { name: "Мирзохид Пулатов (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2005 },
      { name: "Умид Сафаров (Демо)", position: "MIDFIELDER", jersey: 12, birthYear: 2004 },
      { name: "Искандар Джураев (Демо)", position: "FORWARD", jersey: 9, birthYear: 2005 },
      { name: "Отабек Якубов (Демо)", position: "FORWARD", jersey: 19, birthYear: 2006 },
    ],
  },
  {
    name: "MDIS Tashkent",
    shortName: "MDIS",
    slug: "mdis-tashkent",
    city: "Ташкент",
    email: "manager.mdis@marra-demo.example",
    managerName: "Камилла Юсупова (Демо)",
    teamName: "MDIS Eagles",
    shortCode: "MDIS",
    color: "#F59E0B",
    descRu:
      "Сингапурский институт развития менеджмента в Ташкенте — активный участник университетских спортивных лиг.",
    descUz:
      "Toshkentdagi Singapur menejmentni rivojlantirish instituti — universitet sport ligalari faol ishtirokchisi.",
    ratings: {
      football: { ratingM: 1080, events: 6, w: 3, d: 1, l: 2 },
      volleyball: { ratingM: 1160, events: 6, w: 4, d: 0, l: 2 },
      chess: { ratingM: 1050, events: 5, w: 2, d: 2, l: 1 },
      mathematics: { ratingM: 1075, events: 1 },
      itAlgorithms: { ratingM: 1060, events: 1 },
    },
    players: [
      { name: "Артур Ким (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2004 },
      { name: "Саид Акрамов (Демо)", position: "DEFENDER", jersey: 3, birthYear: 2004 },
      { name: "Мухаммад Алимов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 2005 },
      { name: "Данияр Бекмуратов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 2004 },
      { name: "Тимур Садыков (Демо)", position: "MIDFIELDER", jersey: 10, birthYear: 2005 },
      { name: "Шохжахон Умаров (Демо)", position: "FORWARD", jersey: 9, birthYear: 2005 },
    ],
  },
  {
    name: "Webster University in Tashkent",
    shortName: "Webster",
    slug: "webster-tashkent",
    city: "Ташкент",
    email: "manager.webster@marra-demo.example",
    managerName: "Алишер Насиров (Демо)",
    teamName: "Webster Gorloks",
    shortCode: "WEB",
    color: "#8B5CF6",
    descRu:
      "Университет Вебстера в Ташкенте — участник футбольной и волейбольной лиг MARRA.",
    descUz:
      "Toshkentdagi Vebster universiteti — MARRA futbol va voleybol ligalari ishtirokchisi.",
    ratings: {
      football: { ratingM: 1045, events: 5, w: 2, d: 1, l: 2 },
      volleyball: { ratingM: 1130, events: 5, w: 3, d: 0, l: 2 },
      chess: { ratingM: 1020, events: 3, w: 1, d: 1, l: 1 },
      mathematics: { ratingM: 1000, events: 0 },
      itAlgorithms: { ratingM: 1040, events: 1 },
    },
    players: [
      { name: "Бекзод Рахимов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2004 },
      { name: "Фарход Камилов (Демо)", position: "DEFENDER", jersey: 2, birthYear: 2005 },
      { name: "Азизбек Маматкулов (Демо)", position: "DEFENDER", jersey: 4, birthYear: 2004 },
      { name: "Сарвар Тураев (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2005 },
      { name: "Нодирбек Ибрагимов (Демо)", position: "MIDFIELDER", jersey: 11, birthYear: 2004 },
      { name: "Жавохир Саидов (Демо)", position: "FORWARD", jersey: 9, birthYear: 2005 },
    ],
  },
  {
    name: "Tashkent State University of Economics",
    shortName: "TDIU",
    slug: "tdiu-tashkent",
    city: "Ташкент",
    email: "manager.tdiu@marra-demo.example",
    managerName: "Шухрат Исмаилов (Демо)",
    teamName: "TDIU Finance",
    shortCode: "TDIU",
    color: "#14B8A6",
    descRu:
      "Ташкентский государственный экономический университет — сильная школа прикладной математики, шахмат и футбола.",
    descUz:
      "Toshkent davlat iqtisodiyot universiteti — amaliy matematika, shaxmat va futbol bo'yicha kuchli maktab.",
    ratings: {
      football: { ratingM: 1030, events: 5, w: 2, d: 1, l: 2 },
      volleyball: { ratingM: 1015, events: 4, w: 2, d: 0, l: 2 },
      chess: { ratingM: 1170, events: 6, w: 4, d: 1, l: 1 },
      mathematics: { ratingM: 1190, events: 2 },
      itAlgorithms: { ratingM: 1080, events: 1 },
    },
    players: [
      { name: "Абдулла Каримов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Миржалол Эргашев (Демо)", position: "DEFENDER", jersey: 4, birthYear: 2004 },
      { name: "Хусанбой Холматов (Демо)", position: "DEFENDER", jersey: 5, birthYear: 2005 },
      { name: "Дониёр Расулов (Демо)", position: "MIDFIELDER", jersey: 7, birthYear: 2004 },
      { name: "Илхомжон Содиков (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2005 },
      { name: "Асадбек Норматов (Демо)", position: "FORWARD", jersey: 9, birthYear: 2004 },
    ],
  },
  {
    name: "National University of Uzbekistan",
    shortName: "NUUz",
    slug: "nuuz-tashkent",
    city: "Ташкент",
    email: "manager.nuuz@marra-demo.example",
    managerName: "Ойбек Хасанов (Демо)",
    teamName: "NUUz Classics",
    shortCode: "NUUZ",
    color: "#EC4899",
    descRu:
      "Национальный университет Узбекистана имени Мирзо Улугбека — лидер фундаментальной математики и шахматной лиги.",
    descUz:
      "Mirzo Ulug'bek nomidagi O'zbekiston Milliy universiteti — fundamental matematika va shaxmat ligasi yetakchisi.",
    ratings: {
      football: { ratingM: 990, events: 5, w: 1, d: 2, l: 2 },
      volleyball: { ratingM: 1040, events: 5, w: 2, d: 0, l: 3 },
      chess: { ratingM: 1275, events: 7, w: 5, d: 2, l: 0 },
      mathematics: { ratingM: 1430, events: 2 },
      itAlgorithms: { ratingM: 1280, events: 2 },
    },
    players: [
      { name: "Улугбек Касымов (Демо)", position: "GOALKEEPER", jersey: 1, birthYear: 2003 },
      { name: "Сардорбек Азимов (Демо)", position: "DEFENDER", jersey: 2, birthYear: 2004 },
      { name: "Музаффар Хакимов (Демо)", position: "DEFENDER", jersey: 6, birthYear: 2005 },
      { name: "Фаррухбек Сафаров (Демо)", position: "MIDFIELDER", jersey: 8, birthYear: 2004 },
      { name: "Отабек Зокиров (Демо)", position: "MIDFIELDER", jersey: 10, birthYear: 2005 },
      { name: "Жасурбек Исмоилов (Демо)", position: "FORWARD", jersey: 9, birthYear: 2004 },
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
      "[MARRA demo:seed] Refusing to seed demo data when NODE_ENV=production."
    );
    process.exit(1);
  }

  if (process.env.DATABASE_URL?.trim() && process.env.ALLOW_DEMO_SEED !== "true") {
    console.error(
      "[MARRA demo:seed] Refusing to seed demo data against external DATABASE_URL. Unset DATABASE_URL to use isolated .data/bsl-demo-pg."
    );
    process.exit(1);
  }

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
    console.info(`[MARRA demo:reset] Cleared isolated demo directory: ${demoPgDir}`);
  }

  await ensureDbReady();

  const existingSeason = await query<{ id: string }>(
    "SELECT id FROM seasons WHERE slug = 'marra-demo-season-2026' LIMIT 1"
  );
  if (existingSeason.rows.length > 0) {
    // Keep every demo account on the current demo password, even in an existing dataset.
    await query(
      "UPDATE users SET password_hash = $1 WHERE email LIKE '%@marra-demo.example'",
      [hashPassword(resolveDemoPassword())]
    );
    console.info(
      `[MARRA demo:seed] Isolated demo dataset already present in ${demoPgDir}. Use 'npm run demo:reset' to rebuild cleanly.`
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

  const demoPassHash = hashPassword(resolveDemoPassword());

  // 1. Demo governance accounts (.example addresses only)
  const adminId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('admin@marra-demo.example', $1, 'Рустам Каримов (Демо-админ)', 'Комиссар платформы MARRA', $2, TRUE, NOW())
       RETURNING id`,
      [demoPassHash, roleMap.get("SUPER_ADMIN")]
    )
  ).rows[0]!.id;

  const organizerId = (
    await query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, job_title, role_id, is_active, email_verified_at)
       VALUES ('organizer@marra-demo.example', $1, 'Сардор Алимов (Демо-организатор)', 'Директор университетских соревнований MARRA', $2, TRUE, NOW())
       RETURNING id`,
      [demoPassHash, roleMap.get("ORGANIZER")]
    )
  ).rows[0]!.id;

  const organizerActor: SessionUser = {
    id: organizerId,
    email: "organizer@marra-demo.example",
    fullName: "Сардор Алимов (Демо-организатор)",
    role: "ORGANIZER",
    organizationId: null,
    bankId: null,
    bankName: null,
    bankSlug: null,
    bankStatus: null,
  };

  // 2. Demo Season 2026 & University Venues
  const seasonId = (
    await query<{ id: string }>(
      `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
       VALUES ('Сезон MARRA 2026', 'marra-demo-season-2026', 2026, '2026-03-01T00:00:00Z', '2026-12-20T23:59:59Z', TRUE)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueA = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Арена «Бунёдкор» — Университетское поле 2', 'Ташкент', 'Чиланзарский район, Ташкент', 'artificial_turf', 1200)
       RETURNING id`
    )
  ).rows[0]!.id;

  const venueB = (
    await query<{ id: string }>(
      `INSERT INTO venues (name, city, address, surface_type, capacity)
       VALUES ('Спорткомплекс INHA / Центральный зал', 'Ташкент', 'Мирзо-Улугбекский район, Ташкент', 'indoor_arena', 1500)
       RETURNING id`
    )
  ).rows[0]!.id;

  // 3. Seed 8 Uzbekistan Universities, Managers, Football Teams, Players & M-Ratings
  const createdOrgs: {
    orgId: string;
    teamId: string;
    managerId: string;
    playerIds: string[];
    shortCode: string;
    spec: DemoUniversitySpec;
  }[] = [];

  for (const u of DEMO_UNIVERSITIES) {
    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (
           name, short_name, slug, type, city,
           description_ru, description_uz, status, verified_at, verified_by
         )
         VALUES ($1, $2, $3, 'UNIVERSITY', $4, $5, $6, 'VERIFIED', NOW(), $7)
         RETURNING id`,
        [u.name, u.shortName, u.slug, u.city, u.descRu, u.descUz, adminId]
      )
    ).rows[0]!.id;

    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, job_title, role_id, organization_id, is_active, email_verified_at)
         VALUES ($1, $2, $3, 'Координатор студенческого спорта и олимпиад', $4, $5, TRUE, NOW())
         RETURNING id`,
        [u.email, demoPassHash, u.managerName, roleMap.get("ORG_MANAGER"), orgId]
      )
    ).rows[0]!.id;

    const teamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, captain_name, primary_color, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [orgId, footballId, u.teamName, u.shortCode, u.players[4]!.name, u.color, managerId]
      )
    ).rows[0]!.id;

    // Also register Volleyball & Chess squads for multi-discipline demonstration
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

    const playerIds: string[] = [];
    for (let i = 0; i < u.players.length; i += 1) {
      const p = u.players[i]!;
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [orgId, teamId, p.name, p.position, p.jersey, p.birthYear]
        )
      ).rows[0]!.id;
      playerIds.push(pid);
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, is_captain, status)
         VALUES ($1, $2, NULL, $3, $4, $5, 'ACTIVE')`,
        [teamId, pid, p.jersey, p.position, i === 4]
      );
    }

    // Seed MARRA M-ratings across Sports (Football, Volleyball, Chess) + Academics (Math, IT/Algorithms)
    const disciplineRatings: {
      discId: string;
      ratingM: number;
      events: number;
      w: number;
      d: number;
      l: number;
      sourceType: "ELO_MATCH" | "NON_ELO_TOURNAMENT";
    }[] = [
      { discId: footballId, ...u.ratings.football, sourceType: "ELO_MATCH" },
      { discId: volleyballId, ...u.ratings.volleyball, sourceType: "ELO_MATCH" },
      { discId: chessId, ...u.ratings.chess, sourceType: "ELO_MATCH" },
      {
        discId: mathId,
        ratingM: u.ratings.mathematics.ratingM,
        events: u.ratings.mathematics.events,
        w: 0,
        d: 0,
        l: 0,
        sourceType: "NON_ELO_TOURNAMENT",
      },
      {
        discId: itAlgoId,
        ratingM: u.ratings.itAlgorithms.ratingM,
        events: u.ratings.itAlgorithms.events,
        w: 0,
        d: 0,
        l: 0,
        sourceType: "NON_ELO_TOURNAMENT",
      },
    ];

    for (const dr of disciplineRatings) {
      // The table above is written on the old 1000-start scale; the site now
      // starts everyone at 1000 and a win is worth ~150, so stretch it.
      const ratingM = START_RATING + (dr.ratingM - 1000) * DEMO_RATING_STRETCH;
      const peak = Math.max(START_RATING, ratingM);
      await query(
        `INSERT INTO organization_discipline_ratings (
           season_id, organization_id, discipline_id,
           rating_m, peak_rating_m, rated_events_count, wins, draws, losses
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [seasonId, orgId, dr.discId, ratingM, peak, dr.events, dr.w, dr.d, dr.l]
      );

      if (ratingM !== START_RATING) {
        await query(
          `INSERT INTO rating_ledger (
             season_id, organization_id, discipline_id, source_type,
             rating_before, delta, rating_after, meta_json
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
          [
            seasonId,
            orgId,
            dr.discId,
            dr.sourceType,
            START_RATING,
            ratingM - START_RATING,
            ratingM,
            JSON.stringify({ seededDemo: true, ratedEvents: dr.events }),
          ]
        );
      }
    }

    createdOrgs.push({
      orgId,
      teamId,
      managerId,
      playerIds,
      shortCode: u.shortCode,
      spec: u,
    });
  }

  const [t0, t1, t2, t3, t4, t5] = createdOrgs;

  // 4. Completed Tournament 1 (SPORTS / ELO / CITY): MARRA University Football Cup 2026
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
         'MARRA University Football Cup 2026', 'marra-university-football-cup-2026',
         'Завершённый весенний межуниверситетский кубок по футболу среди ведущих вузов Ташкента: групповой этап, плей-офф с серией пенальти и финал.',
         'Toshkentning yetakchi universitetlari o''rtasidagi yakunlangan bahorgi futbol kubogi: guruh bosqichi, penaltilar seriyali pley-off va final.',
         'Групповой этап (3 очка победа, 1 ничья, 0 поражение), полуфиналы, матч за 3-е место и финал. Все матчи рейтинговые.',
         'Guruh bosqiçi (ğalaba 3, durang 1, mağlubiyat 0), yarim final, 3-örin va final. Barça öyinlar reytingli.',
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

  await completeTournamentTx({ tournamentId: springId, actor: organizerActor });

  // 5. Completed Academic Olympiad (ACADEMICS / NON_ELO / NATIONAL) -> populates competition_placements & ranking_awards
  const nationalPolicy = getTierRankingPolicy("NATIONAL");
  const algoOlympiadId = (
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
         'MARRA National Algorithms Olympiad 2026', 'marra-algorithms-olympiad-2026',
         'Республиканская университетская олимпиада по алгоритмам и спортивному программированию: очки за итоговые места.',
         'Algoritmlar va sport dasturlaş böyiça respublika universitet olimpiadasi: yakuniy örinlar uçun oçkolar.',
         '5 часов, 10 задач в формате ICPC. Распределение M-баллов по тиру NATIONAL: 250 / 150 / 100 / 50 / 25.',
         '5 soat, ICPC formatidagi 10 ta masala. NATIONAL daraja bo''yicha M-ballar: 250 / 150 / 100 / 50 / 25.',
         'LEAGUE', 'COMPLETED', 'NON_ELO', 'NATIONAL', TRUE,
         16, 3, 5,
         $4::jsonb, '2026-06-10T05:00:00Z', '2026-06-10T10:00:00Z', NOW()
       )
       RETURNING id`,
      [seasonId, itAlgoId, organizerId, JSON.stringify(nationalPolicy)]
    )
  ).rows[0]!.id;

  const olympiadOrder = [
    { org: createdOrgs[2]!, placement: 1, score: 940 }, // INHA
    { org: createdOrgs[3]!, placement: 2, score: 885 }, // TUIT
    { org: createdOrgs[7]!, placement: 3, score: 830 }, // NUUz
    { org: createdOrgs[0]!, placement: 4, score: 790 }, // TEAM
    { org: createdOrgs[1]!, placement: 5, score: 740 }, // WIUT
    { org: createdOrgs[6]!, placement: 6, score: 695 }, // TDIU
    { org: createdOrgs[4]!, placement: 7, score: 650 }, // MDIS
    { org: createdOrgs[5]!, placement: 8, score: 610 }, // Webster
  ];

  for (const row of olympiadOrder) {
    await query(
      `INSERT INTO competition_placements (tournament_id, organization_id, team_id, placement, score)
       VALUES ($1, $2, NULL, $3, $4)`,
      [algoOlympiadId, row.org.orgId, row.placement, row.score]
    );
  }

  const olympiadAwards = computeNonEloTournamentAwards(
    olympiadOrder.map((o) => ({
      organizationId: o.org.orgId,
      teamId: null,
      placement: o.placement,
    })),
    "NATIONAL"
  );

  for (const award of olympiadAwards) {
    await query(
      `INSERT INTO ranking_awards (
         season_id, tournament_id, discipline_id, organization_id, team_id,
         placement, points_awarded, policy_snapshot_json, awarded_by
       )
       VALUES ($1, $2, $3, $4, NULL, $5, $6, $7::jsonb, $8)
       ON CONFLICT (tournament_id, organization_id) DO NOTHING`,
      [
        seasonId,
        algoOlympiadId,
        itAlgoId,
        award.organizationId,
        award.placement,
        award.pointsAwarded,
        JSON.stringify(award.policySnapshot),
        organizerId,
      ]
    );
  }

  // 6. Tournament 3 (REGISTRATION_OPEN / LIVE SHOWCASE): MARRA Autumn University Cup 2026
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
         'MARRA Autumn University Cup 2026', 'marra-autumn-university-cup-2026',
         'Текущий осенний межуниверситетский турнир по футболу: групповой этап, открытая регистрация и LIVE-матч.',
         'Joriy kuzgi universitetlararo futbol turniri: guruh bosqichi, ochiq ro''yxatdan o''tish va LIVE-o''yin.',
         'Классический регламент футбола MARRA (3/1/0). Топ-2 выходят в финал.',
         'MARRA klassik futbol reglamenti (3/1/0). Eng yaxshi 2 jamoa finalga chiqadi.',
         'GROUP_AND_KNOCKOUT', 'REGISTRATION_OPEN', 'ELO', 'LOCAL', TRUE,
         8, 5, 18,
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

  for (const org of [t0!, t1!, t4!]) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [autumnId, org.teamId, org.orgId, org.managerId, organizerId]
    );
    for (const pid of org.playerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [org.teamId, pid, autumnId]
      );
    }
    await query(
      `INSERT INTO group_memberships (tournament_id, group_id, team_id)
       VALUES ($1, $2, $3)`,
      [autumnId, autumnGroupId, org.teamId]
    );
  }

  // Pending entry (Webster) for live Organizer / Org Manager approval/withdraw demo
  await query(
    `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status)
     VALUES ($1, $2, $3, $4, 'PENDING')`,
    [autumnId, t5!.teamId, t5!.orgId, t5!.managerId]
  );
  for (const pid of t5!.playerIds) {
    await query(
      `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
       VALUES ($1, $2, $3, 'ACTIVE')`,
      [t5!.teamId, pid, autumnId]
    );
  }

  const autumnM1Id = (
    await query<{ id: string }>(
      `INSERT INTO matches (
         tournament_id, discipline_id, season_id, group_id,
         stage, match_type, is_rated, round_name, match_number,
         home_team_id, away_team_id, venue_id, scheduled_at, status
       )
       VALUES ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Тур 1', 1, $5, $6, $7, '2026-11-18T13:00:00Z', 'SCHEDULED')
       RETURNING id`,
      [autumnId, footballId, seasonId, autumnGroupId, t0!.teamId, t1!.teamId, venueA]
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
       tournament_id, discipline_id, season_id, group_id,
       stage, match_type, is_rated, round_name, match_number,
       home_team_id, away_team_id, venue_id, scheduled_at, status, home_score, away_score
     )
     VALUES
       ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Тур 2', 2, $5, $6, $7, '2026-11-20T14:00:00Z', 'LIVE', 1, 1),
       ($1, $2, $3, $4, 'GROUP', 'CHAMPIONSHIP', TRUE, 'Тур 3', 3, $8, $6, $9, '2026-11-24T13:00:00Z', 'SCHEDULED', NULL, NULL)`,
    [autumnId, footballId, seasonId, autumnGroupId, t0!.teamId, t4!.teamId, venueA, t1!.teamId, venueB]
  );

  // 6b. CORPORATE division demo: fictional banks & companies (clearly marked "Демо",
  // no real brands or logos) + a corporate football league with rated, confirmed matches.
  const DEMO_CORPORATES: {
    name: string;
    shortName: string;
    slug: string;
    kind: "BANK" | "COMPANY";
    email: string;
    managerName: string;
    teamName: string;
    shortCode: string;
    color: string;
  }[] = [
    {
      name: "Демо Банк «Восток»",
      shortName: "Vostok Demo",
      slug: "demo-bank-vostok",
      kind: "BANK",
      email: "manager.vostok@marra-demo.example",
      managerName: "Азиз Каримов (Демо)",
      teamName: "Vostok Bank FC",
      shortCode: "VBK",
      color: "#1D4ED8",
    },
    {
      name: "Демо Банк «Самарканд Финанс»",
      shortName: "SamFin Demo",
      slug: "demo-bank-samfin",
      kind: "BANK",
      email: "manager.samfin@marra-demo.example",
      managerName: "Нодира Юсупова (Демо)",
      teamName: "SamFin FC",
      shortCode: "SFN",
      color: "#047857",
    },
    {
      name: "Демо Food Group",
      shortName: "Food Demo",
      slug: "demo-food-group",
      kind: "COMPANY",
      email: "manager.food@marra-demo.example",
      managerName: "Бекзод Алиев (Демо)",
      teamName: "Food Group United",
      shortCode: "FGU",
      color: "#B45309",
    },
    {
      name: "Демо Tech Company",
      shortName: "Tech Demo",
      slug: "demo-tech-company",
      kind: "COMPANY",
      email: "manager.tech@marra-demo.example",
      managerName: "Шахзод Тошматов (Демо)",
      teamName: "Tech Company FC",
      shortCode: "TCF",
      color: "#7C3AED",
    },
  ];
  const DEMO_POSITIONS = ["GOALKEEPER", "DEFENDER", "DEFENDER", "MIDFIELDER", "MIDFIELDER", "FORWARD"] as const;

  const corpOrgs: { orgId: string; teamId: string; managerId: string; playerIds: string[] }[] = [];
  for (const c of DEMO_CORPORATES) {
    const orgId = (
      await query<{ id: string }>(
        `INSERT INTO organizations (
           name, short_name, slug, type, corporate_kind, city,
           description_ru, description_uz, status, verified_at, verified_by
         )
         VALUES ($1, $2, $3, 'CORPORATE', $4, 'Ташкент', $5, $6, 'VERIFIED', NOW(), $7)
         RETURNING id`,
        [
          c.name,
          c.shortName,
          c.slug,
          c.kind,
          "Вымышленная организация для демонстрации корпоративного дивизиона MARRA.",
          "MARRA korporativ divizionini namoyiş qiliş uçun öylab topilgan taşkilot.",
          adminId,
        ]
      )
    ).rows[0]!.id;
    const managerId = (
      await query<{ id: string }>(
        `INSERT INTO users (email, password_hash, full_name, job_title, role_id, organization_id, is_active, email_verified_at)
         VALUES ($1, $2, $3, 'HR / корпоративная культура', $4, $5, TRUE, NOW())
         RETURNING id`,
        [c.email, demoPassHash, c.managerName, roleMap.get("ORG_MANAGER"), orgId]
      )
    ).rows[0]!.id;
    const teamId = (
      await query<{ id: string }>(
        `INSERT INTO teams (organization_id, discipline_id, name, short_code, primary_color, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [orgId, footballId, c.teamName, c.shortCode, c.color, managerId]
      )
    ).rows[0]!.id;
    const playerIds: string[] = [];
    for (let i = 0; i < DEMO_POSITIONS.length; i += 1) {
      const pid = (
        await query<{ id: string }>(
          `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number, birth_year)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [orgId, teamId, `Сотрудник ${c.shortCode}-${i + 1} (Демо)`, DEMO_POSITIONS[i], i + 1, 1990 + i]
        )
      ).rows[0]!.id;
      playerIds.push(pid);
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, jersey_number, position, status)
         VALUES ($1, $2, NULL, $3, $4, 'ACTIVE')`,
        [teamId, pid, i + 1, DEMO_POSITIONS[i]]
      );
    }
    corpOrgs.push({ orgId, teamId, managerId, playerIds });
  }

  const corpLeagueId = (
    await query<{ id: string }>(
      `INSERT INTO tournaments (
         season_id, discipline_id, organizer_id, name, slug,
         description_ru, description_uz, rules_ru, rules_uz,
         format, status, scoring_mode, tier, is_rated, division,
         max_teams, min_roster_size, max_roster_size,
         ranking_policy_json, starts_at, ends_at
       )
       VALUES (
         $1, $2, $3,
         'MARRA Corporate Football League 2026 (Демо)', 'marra-corporate-football-league-2026',
         'Демонстрационная корпоративная лига: команды банков и компаний играют по круговой системе, рейтинг считается отдельно от университетов.',
         'Namoyiş korporativ ligasi: banklar va kompaniyalar jamoalari aylanma tizimda öynaydi, reyting universitetlardan alohida hisoblanadi.',
         'Круговая система, 3 очка за победу. Рейтинг считается только внутри корпоративного дивизиона.',
         'Aylanma tizim, ğalaba uçun 3 oçko. Reyting faqat korporativ divizion içida hisoblanadi.',
         'LEAGUE', 'ACTIVE', 'ELO', 'CITY', TRUE, 'CORPORATE',
         8, 5, 18,
         $4::jsonb, '2026-10-01T13:00:00Z', '2026-12-20T17:00:00Z'
       )
       RETURNING id`,
      [seasonId, footballId, organizerId, JSON.stringify(getTierRankingPolicy("CITY"))]
    )
  ).rows[0]!.id;

  for (const org of corpOrgs) {
    await query(
      `INSERT INTO tournament_entries (tournament_id, team_id, organization_id, submitted_by, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, 'APPROVED', $5, NOW())`,
      [corpLeagueId, org.teamId, org.orgId, org.managerId, organizerId]
    );
    for (const pid of org.playerIds) {
      await query(
        `INSERT INTO team_rosters (team_id, player_id, tournament_id, status)
         VALUES ($1, $2, $3, 'ACTIVE')`,
        [org.teamId, pid, corpLeagueId]
      );
    }
  }

  const [c0, c1, c2, c3] = corpOrgs;
  const corpFixtures: [string, string, number | null, number | null, string][] = [
    [c0!.teamId, c1!.teamId, 2, 1, "2026-10-05T13:00:00Z"],
    [c2!.teamId, c3!.teamId, 0, 0, "2026-10-05T15:00:00Z"],
    [c0!.teamId, c2!.teamId, 1, 3, "2026-10-19T13:00:00Z"],
    [c1!.teamId, c3!.teamId, 2, 2, "2026-10-19T15:00:00Z"],
    [c0!.teamId, c3!.teamId, 1, 0, "2026-11-02T13:00:00Z"],
    [c1!.teamId, c2!.teamId, 0, 2, "2026-11-02T15:00:00Z"],
    // Second round: upcoming fixtures
    [c1!.teamId, c0!.teamId, null, null, "2026-12-07T13:00:00Z"],
    [c3!.teamId, c2!.teamId, null, null, "2026-12-07T15:00:00Z"],
  ];
  // A round-robin gets its single table automatically, as on the real site.
  const corpTableId = await withTenantTransaction(organizerActor, (tx) =>
    ensureLeagueTableTx(tx, corpLeagueId)
  );
  let corpMatchNumber = 1;
  for (const [home, away, hs, as, dt] of corpFixtures) {
    const mid = (
      await query<{ id: string }>(
        `INSERT INTO matches (
           tournament_id, discipline_id, season_id,
           stage, match_type, is_rated, round_name, match_number,
           home_team_id, away_team_id, venue_id, scheduled_at, status, group_id
         )
         VALUES ($1, $2, $3, 'GROUP', 'CHAMPIONSHIP', TRUE, $4, $5, $6, $7, $8, $9, 'SCHEDULED', $10)
         RETURNING id`,
        [corpLeagueId, footballId, seasonId, `Тур ${Math.ceil(corpMatchNumber / 2)}`, corpMatchNumber, home, away, venueA, dt, corpTableId]
      )
    ).rows[0]!.id;
    if (hs !== null && as !== null) {
      await confirmMatchResultTx({ matchId: mid, homeScore: hs, awayScore: as, actor: organizerActor });
    }
    corpMatchNumber += 1;
  }

  // 7. Pending Organization Verification Application + Active Invitation for /admin demo
  await query(
    `INSERT INTO organization_applications (
       bank_name, short_name, bank_slug, license_number, city, website_url, description,
       applicant_name, applicant_email, applicant_phone, applicant_title, password_hash, status,
       email_confirmed_at
     )
     VALUES (
       'Samarkand State University (Демо-заявка)', 'SamSU', 'samsu-samarkand-demo',
       'EDU-UZ-009', 'Самарканд', 'https://samsu-demo.example',
       'Заявка Самаркандского государственного университета на подключение к сезону MARRA 2026 (футбол, шахматы, математика).',
       'Отабек Султанов (Демо)', 'rep.samsu@marra-demo.example', '+998 66 000 00 99',
       'Руководитель спортивного и академического клуба', $1, 'PENDING',
       NOW()
     )`,
    [demoPassHash]
  );

  await query(
    `INSERT INTO invitations (email, full_name, role_id, token_hash, invited_by, expires_at)
     VALUES ('coord.new@marra-demo.example', 'Мурат Касимов (Демо-приглашение)', $1, $2, $3, NOW() + INTERVAL '7 days')`,
    [roleMap.get("ORGANIZER"), hashToken(generateSecureToken(24)), adminId]
  );

  const pw = demoPasswordLabel();
  console.info("======================================================================");
  console.info(`[MARRA demo:seed] Isolated university demo dataset ready at: ${demoPgDir}`);
  console.info("  Organizations: 8 Uzbekistan Universities (TEAM, WIUT, INHA, TUIT, MDIS, Webster, TDIU, NUUz)");
  console.info("                 + 4 fictional corporates (2 demo banks, 2 demo companies) in a corporate football league");
  console.info(`  CORP MANAGER:  manager.vostok@marra-demo.example / ${pw} (Демо Банк «Восток»)`);
  console.info("  Disciplines:   Football, Volleyball, Chess (SPORTS) + Mathematics, IT/Algorithms (ACADEMICS)");
  console.info(`  SUPER_ADMIN:   admin@marra-demo.example         / ${pw}`);
  console.info(`  ORGANIZER:     organizer@marra-demo.example     / ${pw}`);
  console.info(`  ORG_MANAGER:   manager.team@marra-demo.example  / ${pw} (TEAM University)`);
  console.info("======================================================================");

  await closeDb();
}

main().catch((err) => {
  console.error("[MARRA demo:seed] Failed:", err);
  process.exit(1);
});
