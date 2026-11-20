# Bank Sports League (BSL) — Deployment & Operations Guide

## 1. Environment Variables
Copy `.env.example` to `.env.local` for local development or configure in your hosting platform:

| Variable | Required in Production | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Yes | PostgreSQL 16+ connection string (Supabase or Uzbekistan-hosted PostgreSQL). When omitted locally, BSL automatically uses embedded PostgreSQL (`@electric-sql/pglite`) persisted at `.data/bsl-pg`. |
| `APP_URL` | Yes | Public canonical URL (e.g., `https://bsl.uz`), used for CSRF origin validation and invitation links. |
| `SESSION_SECRET` | Yes | Random 32+ byte secret for cookie integrity metadata. |
| `BSL_UPLOAD_DIR` | Optional | Directory for verified bank logo uploads (defaults to `public/uploads/banks` locally; swap to S3-compatible / local object storage in production). |
| `NODE_ENV` | Yes | `production` enables `Secure` cookies and disables dev-only seed guards. |

## 2. Clean Production Database Initialization
Production starts with **zero fictional banks, teams, tournaments, or matches**.
1. Apply SQL migrations in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_rls_policies.sql`
   Or run `npm run db:migrate` against `DATABASE_URL`.
2. Provision the first real `SUPER_ADMIN` account via the dedicated bootstrap script (never hardcoded in source):
   ```bash
   ADMIN_EMAIL=admin@bsl.uz ADMIN_PASSWORD=<strong-password> ADMIN_NAME="BSL Administrator" npm run db:bootstrap-admin
   ```
3. **Never run `npm run db:seed` against production.** The seed script explicitly refuses to run when `NODE_ENV=production` unless `ALLOW_DEV_SEED=true` is intentionally set.

## 3. Hosting Cost Profile ($100–200 MVP Budget)
- **Option A — Uzbekistan Data-Localization Compliant VPS (Recommended for real bank employee PII):**
  - Local UZ VPS (2 vCPU / 4 GB RAM / 40 GB NVMe, e.g., Tashkent data center): ~$15–25/month.
  - Self-hosted PostgreSQL 16 + Next.js (`npm run build && npm run start` behind Caddy/Nginx with automatic TLS) + daily `pg_dump` encrypted backups.
- **Option B — Vercel + Managed PostgreSQL / Supabase (for staging / non-PII public preview):**
  - Vercel Hobby/Pro + Supabase Free/Pro ($0–$25/month).
  - Verify Uzbekistan Law No. ZRU-547 localization compliance before storing real citizen PII outside Uzbekistan.

## 4. Backup & Recovery Procedure
1. **Automated Daily Logical Backup:**
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --file="bsl-$(date -u +%Y%m%dT%H%M%SZ).dump"
   ```
2. **Restore Verification (tested monthly on staging):**
   ```bash
   pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DATABASE_URL" bsl-latest.dump
   ```
3. **Point-in-Time Recovery (PITR):** Enable PostgreSQL WAL archiving or managed provider PITR before the first official league matchday.

## 5. Pre-Deployment Checklist
- [ ] `npx tsc --noEmit` passes with 0 errors
- [ ] `npm run lint` passes with 0 errors
- [ ] `npm run test` (unit + DB integration + RBAC security tests) passes 100%
- [ ] `npm run build` succeeds cleanly
- [ ] Playwright E2E & responsive mobile/desktop tests pass
- [ ] Security scan confirms 0 leaked secrets and 0 critical vulnerabilities
- [ ] Production database verified empty of dev seed records
