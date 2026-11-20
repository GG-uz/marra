/**
 * Isolated Local Demo Launcher for Bank Sports League (BSL).
 *
 * Launches the app strictly against the isolated `.data/bsl-demo-pg` database with
 * `BSL_DEMO_MODE=true` so demo records never mix with dev or production databases.
 *
 * Usage:
 *   npm run demo:start           # starts built production server on http://127.0.0.1:3000
 *   npm run demo:dev             # starts Next.js dev server on http://127.0.0.1:3000
 *   DEMO_PORT=3010 npm run demo:start
 */
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const cwd = process.cwd();
const isDev = process.argv.includes("--dev");
const shouldReset = process.argv.includes("--reset");
const port = process.env.DEMO_PORT?.trim() || "3000";
const host = "127.0.0.1";
const demoPgDir = path.join(cwd, ".data", "bsl-demo-pg");
const demoUploadDir = path.join(cwd, ".data", "demo-uploads", "banks");
const demoMailDir = path.join(cwd, ".data", "demo-mail-sink");

const env = {
  ...process.env,
  DATABASE_URL: "",
  BSL_DEMO_MODE: "true",
  BSL_PGLITE_DIR: ".data/bsl-demo-pg",
  BSL_UPLOAD_DIR: demoUploadDir,
  BSL_MAIL_SINK_DIR: demoMailDir,
  MAIL_TRANSPORT: "sink",
  APP_URL: `http://${host}:${port}`,
};

const isWin = process.platform === "win32";
const tsxBin = path.join(cwd, "node_modules", ".bin", isWin ? "tsx.cmd" : "tsx");
const nextBin = path.join(cwd, "node_modules", ".bin", isWin ? "next.cmd" : "next");

if (shouldReset || !fs.existsSync(demoPgDir)) {
  console.info("[BSL demo] Preparing isolated demo database (.data/bsl-demo-pg)...");
  const seedArgs = ["scripts/seed-demo.ts", ...(shouldReset ? ["--reset"] : [])];
  const res = spawnSync(tsxBin, seedArgs, {
    cwd,
    env,
    stdio: "inherit",
    shell: isWin,
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

if (!isDev && !fs.existsSync(path.join(cwd, ".next", "BUILD_ID"))) {
  console.error(
    "[BSL demo] Production build not found (.next/BUILD_ID). Run `npm run build` first, or use `npm run demo:dev`."
  );
  process.exit(1);
}

console.info("");
console.info("======================================================================");
console.info(`  Bank Sports League (BSL) — Isolated Local Demo`);
console.info(`  URL:           http://${host}:${port}`);
console.info(`  Database:      .data/bsl-demo-pg (isolated, non-production)`);
console.info(`  SUPER_ADMIN:   admin@bsl-demo.example       / BslDemo2026!`);
console.info(`  ORGANIZER:     organizer@bsl-demo.example   / BslDemo2026!`);
console.info(`  BANK_MANAGER:  manager.tcb@bsl-demo.example / BslDemo2026!`);
console.info(`  BANK_MANAGER:  manager.nib@bsl-demo.example / BslDemo2026!`);
console.info("======================================================================");
console.info("");

const nextArgs = isDev
  ? ["dev", "--webpack", "-p", port, "-H", host]
  : ["start", "-p", port, "-H", host];

const child = spawn(nextBin, nextArgs, {
  cwd,
  env,
  stdio: "inherit",
  shell: isWin,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
