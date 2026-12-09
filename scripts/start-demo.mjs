/**
 * Isolated Local Demo Launcher for MARRA.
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
const demoPgRel = process.env.BSL_PGLITE_DIR?.trim() || ".data/bsl-demo-pg";
const demoPgDir = path.isAbsolute(demoPgRel)
  ? demoPgRel
  : path.join(cwd, demoPgRel);
const demoUploadDir = path.join(cwd, ".data", "demo-uploads", "banks");
const demoMailDir = path.join(cwd, ".data", "demo-mail-sink");

const env = {
  ...process.env,
  DATABASE_URL: "",
  BSL_DEMO_MODE: "true",
  BSL_PGLITE_DIR: demoPgRel,
  BSL_UPLOAD_DIR: demoUploadDir,
  BSL_MAIL_SINK_DIR: demoMailDir,
  MAIL_TRANSPORT: "sink",
  APP_URL: `http://${host}:${port}`,
};

const tsxCli = path.join(cwd, "node_modules", "tsx", "dist", "cli.mjs");
const nextCli = path.join(cwd, "node_modules", "next", "dist", "bin", "next");

// Always verify (or seed/reset) the isolated demo dataset before starting the server
// so all demo accounts (SUPER_ADMIN, ORGANIZER, BANK_MANAGER) are guaranteed valid.
console.info(
  shouldReset || !fs.existsSync(demoPgDir)
    ? "[MARRA demo] Preparing isolated demo database (.data/bsl-demo-pg)..."
    : "[MARRA demo] Verifying isolated demo database & accounts (.data/bsl-demo-pg)..."
);
const seedArgs = [tsxCli, "scripts/seed-demo.ts", ...(shouldReset ? ["--reset"] : [])];
const res = spawnSync(process.execPath, seedArgs, {
  cwd,
  env,
  stdio: "inherit",
  shell: false,
});
if (res.status !== 0) {
  process.exit(res.status ?? 1);
}

if (!isDev && !fs.existsSync(path.join(cwd, ".next", "BUILD_ID"))) {
  console.error(
    "[MARRA demo] Production build not found (.next/BUILD_ID). Run `npm run build` first, or use `npm run demo:dev`."
  );
  process.exit(1);
}

console.info("");
// Same rule as scripts/demo-password.ts: never print a password the seeder did not set.
const hasCustomDemoPassword =
  Boolean(process.env.DEMO_USER_PASSWORD?.trim()) ||
  (() => {
    try {
      return /^\s*DEMO_USER_PASSWORD\s*=\s*\S/m.test(
        fs.readFileSync(path.join(cwd, ".env.local"), "utf8")
      );
    } catch {
      return false;
    }
  })();
const demoPw = hasCustomDemoPassword ? "<DEMO_USER_PASSWORD>" : "BslDemo2026!";
console.info("======================================================================");
console.info(`  MARRA — Isolated Local Demo`);
console.info(`  URL:           http://${host}:${port}`);
console.info(`  Database:      ${demoPgRel} (isolated, non-production)`);
console.info(`  Mail Sink:     .data/demo-mail-sink (local reset/invite emails; external SMTP disabled)`);
console.info(`  SUPER_ADMIN:   admin@marra-demo.example           / ${demoPw}`);
console.info(`  ORGANIZER:     organizer@marra-demo.example       / ${demoPw}`);
console.info(`  ORG_MANAGER:   manager.team@marra-demo.example    / ${demoPw} (university)`);
console.info(`  ORG_MANAGER:   manager.vostok@marra-demo.example  / ${demoPw} (demo bank)`);
console.info("======================================================================");
console.info("");

const nextArgs = isDev
  ? [nextCli, "dev", "--webpack", "-p", port, "-H", host]
  : [nextCli, "start", "-p", port, "-H", host];

const child = spawn(process.execPath, nextArgs, {
  cwd,
  env,
  stdio: "inherit",
  shell: false,
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
