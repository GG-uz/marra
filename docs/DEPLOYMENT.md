# Bank Sports League (BSL) — Deployment, Security & Operations Runbook

## 1. Deployment Readiness Separation (Honest Status)
| Stage | Status | Requirements |
| :--- | :--- | :--- |
| **Local Demo / Development** | **Ready** | Runs immediately with embedded PostgreSQL (`@electric-sql/pglite`), local logo storage, in-memory rate limiter, and dev mail sink. |
| **Controlled Pilot (Single-Instance UZ VPS)** | **Code-Ready / Infra Pending Human Action** | Requires human provisioning of Uzbekistan VPS, PostgreSQL 16, TLS domain, SMTP account, and Uzbekistan ZRU-547 legal sign-off (see Section 7). |
| **Multi-Instance Production** | **Architecture Ready / Infra Pending** | Requires managed/HA PostgreSQL with WAL/PITR, S3-compatible object storage (`BSL_STORAGE_DRIVER=s3`), distributed Redis rate limiting (`BSL_RATE_LIMIT_BACKEND=redis`), and formal legal & bank security approval. |

---

## 2. Environment Variables
Copy `.env.example` to `.env.local` (dev) or configure via your VPS secret store (never commit real secrets):

| Variable | Pilot / Prod | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Required | Runtime PostgreSQL 16+ URL using the **least-privilege `bsl_app` role** (`NOSUPERUSER`, `NOBYPASSRLS`). |
| `MIGRATION_DATABASE_URL` | Required (CLI) | Dedicated `bsl_migrator` URL used **only** when running `npm run db:migrate`. |
| `BSL_AUTO_MIGRATE` | `false` | Keep `false` in production so the runtime server never attempts DDL under `bsl_app`. |
| `APP_URL` | Required | Canonical HTTPS URL (e.g., `https://bsl.uz`) for CSRF origin validation, invitation links, and password reset links. |
| `SESSION_SECRET` | Required | 32+ byte random secret (`openssl rand -hex 32`). |
| `BSL_STORAGE_DRIVER` | `local` or `s3` | `local` persists logos on VPS volume (`BSL_UPLOAD_DIR=/var/lib/bsl/uploads/banks`); `s3` uses AWS SigV4 against any S3-compatible endpoint. |
| `BSL_RATE_LIMIT_BACKEND` | `memory` or `redis` | `memory` (bounded 5,000 keys) for single-instance pilot; `redis` with `REDIS_REST_URL` + `REDIS_REST_TOKEN` for multi-instance deployments. |
| `MAIL_TRANSPORT` | `smtp` | `sink` (default locally) writes JSON envelopes to `.data/mail-sink`; `smtp` uses `nodemailer` with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. |
| `NODE_ENV` | `production` | Enables `Secure` cookies and blocks dev seeding. |

---

## 3. Least-Privilege PostgreSQL Deployment (Uzbekistan VPS)

### 3.1 Start Persistent PostgreSQL 16 (Loopback-Only)
The repository provides `deploy/docker-compose.postgres.yml` configured with:
- Persistent volume `bsl_pgdata`
- Loopback-only binding (`127.0.0.1:5432`) so PostgreSQL is never reachable from the public internet
- `scram-sha-256` authentication and `Asia/Tashkent` timezone

```bash
docker compose -f deploy/docker-compose.postgres.yml --env-file .env.prod up -d
```

### 3.2 Provision Least-Privilege Roles
Run `deploy/postgres/init-roles.sql` ONCE as the bootstrap database superuser, passing strong random passwords via `psql` variables:

```bash
psql "$POSTGRES_ADMIN_URL" \
  -v bsl_migrator_password="'<STRONG_MIGRATOR_PASSWORD>'" \
  -v bsl_app_password="'<STRONG_APP_PASSWORD>'" \
  -v bsl_backup_password="'<STRONG_BACKUP_PASSWORD>'" \
  -f deploy/postgres/init-roles.sql
```

This creates strictly separated database identities:
1. **`bsl_migrator`** (`NOSUPERUSER`, `NOBYPASSRLS`) — owns schema DDL during `npm run db:migrate`.
2. **`bsl_app_runtime`** (`NOLOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`) — granted table DML + strictly append-only `SELECT, INSERT` on `audit_logs`.
3. **`bsl_app`** (`LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, inherits `bsl_app_runtime`) — used by Next.js at runtime (`DATABASE_URL`). Cannot bypass PostgreSQL Row-Level Security, cannot run DDL, and cannot `UPDATE` or `DELETE` `audit_logs`.
4. **`bsl_backup_reader`** (`LOGIN`, `NOSUPERUSER`, read-only `SELECT`, `BYPASSRLS`) — dedicated strictly to consistent logical `pg_dump` backups with zero write privileges.

### 3.3 Apply Forward-Only SQL Migrations & Bootstrap First Super Admin
Production starts completely clean with **zero fictional banks, teams, tournaments, or matches**:

```bash
MIGRATION_DATABASE_URL="postgres://bsl_migrator:<PW>@127.0.0.1:5432/bsl_production" npm run db:migrate

# Provision the first real SUPER_ADMIN account (never hardcoded)
DATABASE_URL="postgres://bsl_migrator:<PW>@127.0.0.1:5432/bsl_production" \
ADMIN_EMAIL="admin@bsl.uz" \
ADMIN_PASSWORD="<STRONG_INITIAL_ADMIN_PASSWORD>" \
ADMIN_NAME="BSL Super Administrator" \
npm run db:bootstrap-admin
```

### 3.4 Migrations on Vercel (marraapp.uz)
The app never runs DDL at runtime (`BSL_AUTO_MIGRATE=false`), so a deploy whose code needs a new migration breaks pages until the migration is applied (Dec 2026: `/matches/[id]` failed with `column m.referee_name does not exist` because `0017` was never applied).

- **Check (read-only):** `MIGRATION_DATABASE_URL="postgres://..." npm run db:status` lists pending migrations (exit code `2` when some are pending).
- **Apply by hand:** `MIGRATION_DATABASE_URL="postgres://..." npm run db:migrate`.
- **Apply on every production deploy:** Vercel runs the `vercel-build` script (`scripts/vercel-build.mjs`). When `MIGRATION_DATABASE_URL` is set in Vercel's **Production** environment only, it builds, then runs `db:migrate`; a failed migration fails the deploy and the previous version stays live. Preview builds never migrate. Without the variable it only builds, as before. A custom Build Command in Vercel project settings overrides `vercel-build`.

**Never run `npm run db:seed` against staging/pilot/production databases.**

---

## 4. Persistent Logo Storage & Reverse Proxy
- **Single-Instance Pilot (`BSL_STORAGE_DRIVER=local`):**
  - Mount a dedicated persistent directory outside the app release folder, e.g. `/var/lib/bsl/uploads/banks` owned by the non-root app service user (`chmod 750`).
  - Set `BSL_UPLOAD_DIR=/var/lib/bsl/uploads/banks`.
  - Include `/var/lib/bsl/uploads` in nightly encrypted backups alongside PostgreSQL dumps.
- **Multi-Instance / Object Storage (`BSL_STORAGE_DRIVER=s3`):**
  - Configure `BSL_S3_ENDPOINT`, `BSL_S3_BUCKET`, `BSL_S3_REGION`, `BSL_S3_ACCESS_KEY_ID`, `BSL_S3_SECRET_ACCESS_KEY` (e.g., self-hosted MinIO inside Uzbekistan or compliant local S3 provider).
  - BSL uses zero-dependency AWS SigV4 signing (`src/lib/storage/logo-storage.ts`) and serves uploaded logos with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.
- **Reverse Proxy & TLS:** Place Next.js (`127.0.0.1:3000`) behind Caddy or Nginx with HTTPS (Let's Encrypt), HSTS, and request body size limit >= 2 MB for logo uploads.

---

## 5. Automated Backups & Restore Verification
The repository ships two operational scripts under `deploy/scripts/`:

1. **Nightly Logical Backup (`deploy/scripts/backup-postgres.sh`):**
   - Runs `pg_dump --format=custom --compress=9 --no-owner --no-privileges` using `bsl_backup_reader`.
   - Writes a `.sha256` integrity file, supports optional GPG encryption (`GPG_RECIPIENT`), enforces `umask 077`, and prunes files older than `RETENTION_DAYS` (default 30).
   ```bash
   # Example cron entry (03:15 Asia/Tashkent daily)
   15 3 * * * BACKUP_DATABASE_URL="postgres://bsl_backup_reader:<PW>@127.0.0.1:5432/bsl_production" /opt/bsl/deploy/scripts/backup-postgres.sh >> /var/log/bsl-backup.log 2>&1
   ```
2. **Monthly Non-Destructive Restore Drill (`deploy/scripts/restore-verify.sh`):**
   - Verifies SHA-256 checksum, restores into a temporary database (`bsl_restore_verify_<ts>`), asserts `schema_migrations`, `roles`, `banks`, `tournaments`, and `audit_logs` integrity, and drops the temporary database cleanly.
   ```bash
   ADMIN_DATABASE_URL="postgres://postgres:<PW>@127.0.0.1:5432/postgres" \
     ./deploy/scripts/restore-verify.sh /var/backups/bsl/postgres/bsl-latest.dump
   ```
3. **WAL Archiving / PITR:** Before official multi-bank matchdays with live scoring, enable PostgreSQL `archive_mode = on` (WAL archiving to encrypted Uzbekistan backup storage) for Point-in-Time Recovery.

---

## 6. Budget Alignment ($100–200 MVP Budget)
- **Pilot Recommendation (Uzbekistan Data-Localization Compliant):**
  - Tashkent / Uzbekistan VPS (2 vCPU, 4 GB RAM, 50 GB NVMe): ~$15–25/month.
  - Self-hosted PostgreSQL 16 + Next.js (`next start`) + Caddy TLS + local persistent `/var/lib/bsl/uploads` + transactional SMTP relay: **$0 extra SaaS platform cost** beyond VPS + domain + SMTP.
  - Fits comfortably within the $100–200 initial startup budget.

---

## 7. [BLOCKED — HUMAN INFRASTRUCTURE & LEGAL ACTION REQUIRED] Uzbekistan Law No. ZRU-547 Compliance
The following requirements **cannot be completed by code alone** and remain explicitly **BLOCKED pending human action before onboarding real bank employees**:

- [ ] **Uzbekistan Data Residency (Law No. ZRU-547, Article 27-1):** Do NOT store personal data of citizens of the Republic of Uzbekistan (player names, birth years, representative emails/phones) on foreign cloud regions (e.g., US/EU Supabase or US Vercel KV/Blob). Provision PostgreSQL, object/file storage, and backups physically inside Uzbekistan.
- [ ] **Legal & Privacy Review:** Obtain qualified Uzbek legal review of Terms of Use, Privacy Policy, and employee consent forms covering bank representatives and participating players.
- [ ] **Infrastructure Provisioning:** Provision Tashkent VPS, DNS/TLS domain (`bsl.uz` or pilot subdomain), firewall (`ufw`: allow 80/443/SSH only), and off-host encrypted backup target inside Uzbekistan.
- [ ] **Production SMTP Provider:** Configure a verified transactional SMTP server (with SPF, DKIM, and DMARC records) and inject `SMTP_*` credentials via runtime secrets.
- [ ] **First Real Restore Drill:** Run `deploy/scripts/backup-postgres.sh` and `deploy/scripts/restore-verify.sh` on the actual pilot server before inviting the first real bank.
