# Bank Sports League (BSL) — Production Launch Readiness Checklist

Use this checklist as the formal gate before opening Bank Sports League to public or corporate-bank production traffic. Every **P0 (Mandatory)** item must be verified and signed off prior to DNS cutover.

---

## 1. Legal & Uzbekistan Personal Data Compliance (Law No. ZRU-547 as Amended by ZRU-1125) — **P0**

- [ ] **Current Legal Scope Verified (ZRU-1125 dated March 26, 2026 & Resolution No. 415 dated July 29, 2026):** Confirm BSL collects **zero** biometric, genetic, or telecom-operator user data (categories subject to mandatory in-country storage under amended Art. 27-1 and mandatory state registry under amended Art. 20). Confirm primary VPS & PostgreSQL 16 reside in Tashkent, Uzbekistan, and any external SMTP/backup processor sits either in Uzbekistan or an approved Resolution No. 415 jurisdiction (e.g., Germany/France; USA only if EU-U.S. DPF certified).
- [ ] **Qualified Uzbekistan Legal Sign-Off:** Legal counsel approves bilingual RU/UZ Privacy Notice, `/register` consent wording, bank participation agreement controller/processor clauses, data retention periods, and confirms State Register obligations under amended Art. 20.
- [ ] **24h / 72h Breach Escalation Procedure:** Documented incident response protocol for reporting personal data breaches to the Department of Migration and Personalization of the Ministry of Internal Affairs within 24 hours (initial) / 72 hours (detailed) where applicable.
- [ ] **Zero Sample / Demo Data:** Confirm `seed-dev.ts` and `seed-demo.ts` are **never** executed against production (`Dockerfile` excludes both; `NODE_ENV=production`).

---

## 2. Infrastructure, Network & TLS/HTTPS — **P0**

- [ ] **Host Firewall:** Only ports `80/tcp` (HTTPS redirect) and `443/tcp` (TLS) exposed publicly; SSH restricted to key-only authentication on VPN/allowlisted IPs; PostgreSQL port `5432/tcp` bound strictly to `127.0.0.1` or private VLAN.
- [ ] **Reverse Proxy (Caddy or Nginx):**
  - [ ] TLS 1.2 / 1.3 enabled with automated certificate renewal.
  - [ ] `Strict-Transport-Security: max-age=31536000; includeSubDomains` header emitted on HTTPS responses.
  - [ ] Proxy overwrites (never appends) `X-Forwarded-Proto: https` and `X-Forwarded-For` from the real client IP so rate limiting and `Secure` session cookies cannot be spoofed.
  - [ ] Request body limit enforced at reverse proxy (`client_max_body_size 3m` to allow 2 MB bank logos while blocking upload floods).
- [ ] **Canonical Origin Locked:** Set `APP_URL=https://<production-domain>` explicitly (no trailing slash). Verify password-reset and invitation links render the exact canonical domain and fail closed if `APP_URL` is missing.
- [ ] **Process Supervision:** Application runs as a non-root Linux user under `systemd` or Docker with automatic restart on crash and log rotation (`journald` / `logrotate`).

---

## 3. PostgreSQL 16 Database & Least-Privilege Roles — **P0**

- [ ] **Dedicated Database Roles (`deploy/postgres/init-roles.sql`):**
  - [ ] `bsl_migrator` login role created with strong unique password (used exclusively via `MIGRATION_DATABASE_URL` in the `ops` Compose profile for migrations `0001`–`0005`).
  - [ ] `bsl_app` login role created (inheriting `bsl_app_runtime`) with strong unique password and strictly **`NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`**.
  - [ ] `bsl_backup_reader` read-only role created exclusively for `pg_dump` backups.
- [ ] **Migrations Applied:** Run `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod --profile ops run --rm ops npm run db:migrate` and confirm `schema_migrations` contains `0001` through `0005`.
- [ ] **RLS Verification Query:** Confirm `SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('bsl_app', 'bsl_app_runtime');` returns `f | f` for both.
- [ ] **Initial Super Admin Bootstrap:** Run `npm run db:bootstrap-admin` once inside the `ops` container with a unique high-entropy passphrase stored in the organization's password manager (never reuse dev/demo credentials).
- [ ] **Runtime Connection:** Application `DATABASE_URL` points to `bsl_app`, never `postgres` or `bsl_migrator`; `BSL_AUTO_MIGRATE=false`; `BSL_PGLITE_DIR` is unset.

---

## 4. Environment Variables & Secrets Hygiene — **P0**

- [ ] All secrets stored in root/deploy-owned `0600` `deploy/.env.prod` (modeled strictly on `deploy/.env.prod.example`, ignored by `.gitignore`, never committed to Git or shell history).
- [ ] Required variables verified:
  - `NODE_ENV=production`
  - `BSL_DOMAIN=banksportsleague.uz` *(or verified domain)* & `APP_URL=https://<production-domain>`
  - `DATABASE_URL=postgresql://bsl_app:<strong-secret>@postgres:5432/bsl_production`
  - `MIGRATION_DATABASE_URL=postgresql://bsl_migrator:<strong-secret>@postgres:5432/bsl_production`
  - `BACKUP_DATABASE_URL=postgresql://bsl_backup_reader:<strong-secret>@127.0.0.1:5432/bsl_production`
  - `BSL_AUTO_MIGRATE=false`
  - `SESSION_SECRET=<32-byte-random-hex>`
  - `BSL_STORAGE_DRIVER=local` + host mount `/var/lib/bsl/uploads` (`chown -R 1001:1001`, `chmod 750`) mapped to `/var/lib/bsl/uploads` (`BSL_UPLOAD_DIR=/var/lib/bsl/uploads/banks`).
  - `MAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
  - `BSL_RATE_LIMIT_BACKEND=memory` for single-node pilot (or `redis` + `REDIS_REST_URL` + `REDIS_REST_TOKEN` if scaling >1 Node.js instance).
- [ ] Verify `MAIL_TRANSPORT=sink` and `BSL_DEMO_MODE=true` are **NOT** set in production.

---

## 5. Transactional Email (SMTP) — **P0**

- [ ] SPF, DKIM, and DMARC DNS records configured and passing for the `SMTP_FROM` domain.
- [ ] Send a live test invitation (`SUPER_ADMIN` -> `/admin`) and a live password-reset email (`/forgot-password`) to a controlled inbox; confirm links use `https://<production-domain>` and expire after single use.
- [ ] Confirm SMTP credentials are never printed to stdout/stderr logs.

---

## 6. Backup, Encryption & Verified Live Restore Drill — **P0**

- [ ] **Daily Automated Backups:** Schedule `deploy/scripts/backup-postgres.sh` + `deploy/scripts/offsite-sync.sh` via cron (see `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`) with:
  - `BACKUP_DIR=/var/backups/bsl`
  - `BACKUP_UPLOADS_DIR=/var/lib/bsl/uploads/banks`
  - `GPG_RECIPIENT=<ops-public-gpg-key-id>` *(private key kept strictly offline)*
  - `OFFSITE_RCLONE_REMOTE=<configured-remote>` *(syncs `*.gpg` + `*.gpg.sha256` only)*
  - `RETENTION_DAYS=30` (minimum)
- [ ] **Off-Host Replication:** Encrypted daily PostgreSQL dumps (`.dump.gpg` + `.sha256`) and logo archives (`bsl-uploads-*.tar.gz.gpg` + `.sha256`) synced automatically to a secondary Uzbekistan backup host/bucket.
- [ ] **Mandatory Live Restore Drill (Before Launch):** Run `deploy/scripts/restore-verify.sh` on the target PostgreSQL 16 host against the latest `.dump` file and confirm exit code `0`, SHA-256 checksum match, and intact row counts across `banks`, `users`, `players`, and `tournaments`.
- [ ] **Recurring Restore Drills:** Calendar recurring monthly restore verification check with Ops owner.

---

## 7. Security & Dependency Governance — **P0 / P1**

- [ ] **P0 — Live Header Audit:** Run `curl -I https://<production-domain>/` and confirm presence of:
  - `Content-Security-Policy` (without `'unsafe-eval'`)
  - `Strict-Transport-Security`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `X-DNS-Prefetch-Control: off`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy`
- [ ] **P0 — Cookie Audit:** Confirm `Set-Cookie: bsl_session=...` on HTTPS login includes `HttpOnly; Secure; SameSite=Lax` and `Cache-Control: no-store`.
- [ ] **P0 — Negative Smoke Probes:** Verify cross-origin `POST /api/auth/login` returns `403`, >64 KB JSON body returns `413`, `javascript:` URL in bank application returns `400`, and unauthenticated `GET /api/players` returns `401`.
- [x] **P0 — Dependency Security Remediation (Completed in Mission 13.1 — commit `2248708`):**
  - Upgraded `zod` from `^3.25.0` (`3.25.76`) to `^4.6.7`, resolving `GHSA-mrhx-c7xc-m3w5` cleanly with zero peer dependency conflicts (`eslint-plugin-react-hooks@7.1.1` & `zod-validation-error@4.0.2` deduplicated onto `zod@4.6.7`).
  - Upgraded `vitest` and `@vitest/coverage-v8` from `^3.1.4` (`3.2.7`) to `^5.1.1`, resolving all dev-only `vitest`, `@vitest/mocker`, `tinypool`, `glob`, `minimatch`, and `test-exclude` advisories.
  - Verified `npm audit --omit=dev` = **0 vulnerabilities** and `npm audit` = **0 vulnerabilities** (without `--force`, `--legacy-peer-deps`, or overrides).
- [ ] **P1 — CI Audit Gate & Node Runtime Pin:** Enforce `npm audit --omit=dev` in CI and pin target production runtime to Node.js 22.12+ / 24 LTS (matches `vitest@5.1.1` engine requirements).
- [ ] **P1 — Optional Nonce-Based CSP:** Evaluate migrating `script-src 'unsafe-inline'` to per-request CSP nonces in `proxy.ts`.

---

## 8. Go-Live Smoke Test & Rollback Plan — **P0**

- [ ] **Production Smoke Walkthrough (in real browser over HTTPS):**
  1. Load `/`, `/tournaments`, `/rankings`, `/banks`, switch RU ↔ UZ (`O‘RQ-1184` characters `Ö, Ğ, Ş, Ç` render cleanly), verify 0 console / CSP errors.
  2. Log in as `SUPER_ADMIN`, verify `/admin`, create/invite a test organizer or bank manager, and revoke/clean up test account afterward.
  3. Upload a PNG bank logo and verify `/api/uploads/banks/<filename>` serves with `nosniff`.
  4. Confirm automated monitoring check on `/api/health` (`{"status":"ok","db":"ok"}`) returns HTTP `200` under target latency (< 200 ms).
- [ ] **Documented Rollback Procedure:** Retain previous tagged Docker image (`bsl-web:<tag>`), take a manual pre-release `backup-postgres.sh` + `offsite-sync.sh` snapshot before upgrades, and verify `deploy/scripts/rollback.sh` per `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`.
