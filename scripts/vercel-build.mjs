/**
 * Vercel build step (package.json "vercel-build", which Vercel runs instead of "build").
 *
 * 1. Builds the app exactly as `npm run build` does.
 * 2. Only for a PRODUCTION deploy, and only if MIGRATION_DATABASE_URL is set in
 *    Vercel's Production environment, applies pending SQL migrations
 *    (`npm run db:migrate`, bsl_migrator role) after the build has succeeded.
 *
 * Why: production runs with BSL_AUTO_MIGRATE=false, so a deploy whose code needs a
 * new migration used to go live before anyone ran `db:migrate` by hand
 * (Dec 2026: /matches/[id] failed with "column m.referee_name does not exist"
 * because 0017 was never applied).
 *
 * If a migration fails, this step fails, so Vercel keeps the previous deployment
 * live instead of shipping code the database cannot serve.
 * Preview deployments never touch the database. Without MIGRATION_DATABASE_URL the
 * behaviour is unchanged: build only, with a warning.
 */
import { spawnSync } from "node:child_process";

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit", env: process.env });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

run("npm", ["run", "build"]);

const isProduction = process.env.VERCEL_ENV === "production";
const hasMigratorUrl = Boolean(process.env.MIGRATION_DATABASE_URL?.trim());

if (!isProduction) {
  console.info(`[MARRA vercel-build] ${process.env.VERCEL_ENV ?? "local"} build: migrations skipped.`);
} else if (!hasMigratorUrl) {
  console.warn(
    "[MARRA vercel-build] MIGRATION_DATABASE_URL is not set for Production: migrations NOT applied. " +
      "Run `npm run db:migrate` against the production database by hand."
  );
} else {
  console.info("[MARRA vercel-build] Production deploy: applying pending migrations.");
  run("npm", ["run", "db:migrate"]);
}
