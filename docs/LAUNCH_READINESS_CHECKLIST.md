# Bank Sports League (BSL) — Production Launch Readiness Checklist

Use this checklist as the formal gate before opening Bank Sports League to public or corporate-bank production traffic. Every **P0 (Mandatory)** item must be verified and signed off prior to DNS cutover.

---

## 1. Legal & Uzbekistan Data Localization (Law No. ZRU-547) — **P0**

- [ ] **Server Residency:** Application VPS, PostgreSQL 16 server, uploaded logo storage, and off-host encrypted backup destination are physically hosted in data centers located inside the Republic of Uzbekistan.
- [ ] **No Cross-Border PII Leakage:** Confirm zero third-party analytics, session replay, external CDN font fetches (`next/font/google` self-hosts fonts locally at build time), or foreign SMTP relays processing Uzbekistan personal data outside legal compliance scope.
- [ ] **Privacy Policy & Consent Review:** Legal counsel / compliance officer approves privacy terms for player names, birth years, bank manager contacts, and representative applications under Uzbekistan Law No. ZRU-547 ("On Personal Data").
- [ ] **Zero Sample / Demo Data:** Confirm `seed-dev.ts` and `seed-demo.ts` are **never** executed against the production database (`ALLOW_DEV_SEED` unset; `NODE_ENV=production`).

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
  - [ ] `bsl_migrator` role created with strong unique password (used exclusively for running migrations `0001`–`0005`).
  - [ ] `bsl_app_runtime` role created with strong unique password and strictly **`NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`**.
- [ ] **Migrations Applied:** Run `npm run db:migrate` using `bsl_migrator` credentials and confirm `schema_migrations` contains `0001` through `0005`.
- [ ] **RLS Verification Query:** Confirm `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'bsl_app_runtime';` returns `f | f`.
- [ ] **Initial Super Admin Bootstrap:** Run `npm run db:bootstrap-admin` once with a unique high-entropy passphrase stored in the organization's password manager (never reuse dev/demo credentials).
- [ ] **Runtime Connection:** Application `DATABASE_URL` points to `bsl_app_runtime`, never `postgres` or `bsl_migrator`, and `BSL_PGLITE_DIR` is unset.

---

## 4. Environment Variables & Secrets Hygiene — **P0**

- [ ] All secrets stored in root-owned `0600` environment file or secrets manager (never committed to Git or shell history).
- [ ] Required variables verified:
  - `NODE_ENV=production`
  - `APP_URL=https://<production-domain>`
  - `DATABASE_URL=postgresql://bsl_app_runtime:<strong-secret>@<pg-host>:5432/bsl_prod?sslmode=require`
  - `BSL_STORAGE_DRIVER=local` (or configured S3-compatible bucket inside Uzbekistan) and persistent `BSL_UPLOAD_DIR=/var/lib/bsl/uploads` owned by the app user.
  - `BSL_MAIL_DRIVER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
  - `BSL_RATE_LIMIT_BACKEND=redis` + `REDIS_URL` (required if running >1 Node.js instance; single-instance in-memory + Nginx/Caddy edge rate limits acceptable for single-node launch).
- [ ] Verify `BSL_MAIL_DRIVER=outbox` and `BSL_ALLOW_INSECURE_COOKIES` are **NOT** set in production.

---

## 5. Transactional Email (SMTP) — **P0**

- [ ] SPF, DKIM, and DMARC DNS records configured and passing for the `SMTP_FROM` domain.
- [ ] Send a live test invitation (`SUPER_ADMIN` -> `/admin`) and a live password-reset email (`/forgot-password`) to a controlled inbox; confirm links use `https://<production-domain>` and expire after single use.
- [ ] Confirm SMTP credentials are never printed to stdout/stderr logs.

---

## 6. Backup, Encryption & Verified Live Restore Drill — **P0**

- [ ] **Daily Automated Backups:** Schedule `deploy/scripts/backup-postgres.sh` via cron / systemd timer with:
  - `BACKUP_DIR=/var/backups/bsl`
  - `BACKUP_UPLOADS_DIR=/var/lib/bsl/uploads`
  - `BACKUP_GPG_RECIPIENT=<ops-gpg-key-id>` (or encrypted backup volume)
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
  4. Confirm automated monitoring check on `/api/rankings` returns HTTP `200` under target latency (< 200 ms).
- [ ] **Documented Rollback Procedure:** Retain previous container/build artifact and take a manual pre-release `backup-postgres.sh` snapshot immediately before any schema migration or production release.
