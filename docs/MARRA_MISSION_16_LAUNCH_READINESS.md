# MARRA — Mission 16: Production Launch Readiness & Infrastructure Audit

**Date:** 2026-11-21  
**Project:** `D:\AI\Bank Sports League` (Brand: **MARRA**)  
**Audited Baseline Commit:** `fbbda9b` (`main`, working tree clean prior to Mission 16 docs)  
**Target Market:** Uzbekistan (initial launch: commercial banks; 2-person team; initial budget: \$100–\$200)  
**Audit Scope:** Static code & infrastructure review, authoritative `.uz` WHOIS verification, Uzbekistan hosting research, local verification suite (`typecheck`, `lint`, `vitest` + RLS, Playwright E2E, `next build`, `npm audit`), and safe localhost concurrency benchmark. **Zero deployments, zero purchases, zero production code/schema/UI modifications, and zero edits to `D:\AI\Backups`.**

---

## 1. Current Readiness Assessment

### Executive Verdict: **NOT READY TO GO LIVE TODAY (BLOCKED BY 5 P0 LAUNCH BLOCKERS)**

The **application core is strong and locally verified**: Next.js 16 + TypeScript + PostgreSQL RLS + scrypt auth + Manrope/MARRA branding pass all 52 Vitest unit/integration/RLS tests, all 8 Playwright E2E suites, `0` npm vulnerabilities, and handle 20 concurrent local users with `0%` error rate.

However, **MARRA cannot safely accept real public users today** due to **five concrete P0 blockers** uncovered during this audit:
1. **Intended domain `marra.uz` is ALREADY REGISTERED AND ACTIVE** by an independent third party (verified authoritatively via UZINFOCOM `whois.cctld.uz`, valid through `24-Jul-2027`).
2. **`Dockerfile` omits `public/` (`COPY public ./public`)** — deploying the current Docker image would cause **HTTP 404 on every MARRA logo, favicon, and Open Graph image** (`/brand/marra-*.png`).
3. **No live production server, PostgreSQL 16 instance, or HTTPS termination provisioned yet** (Docker Engine was stopped on this workstation, so live container builds and real PostgreSQL 16 restore drills remain **NOT VERIFIED**).
4. **No real external SMTP credentials or verified sender domain configured** — password reset and invitation emails currently write only to local `.data/` mail-sink files.
5. **No published RU/UZ Privacy Notice, operator legal details, or bank participant consent confirmation** yet, and several public-facing phrases (`"Официальные турниры"`, `"Верифицированные банки"`, `"Официальный сезонный рейтинг"`) should be reviewed before inviting commercial banks.

### Phase 1 — 12-Area Production Readiness Matrix

| # | Area | Status | Evidence Basis | Key Findings |
|---|---|---|---|---|
| 1 | Next.js production configuration | **BLOCKED (Docker) / PASS (Local)** | Static review + `next build` (`0` warnings) | `next.config.ts` security headers (CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) and `output: "standalone"` gating are sound locally, **but `Dockerfile` fails to copy `public/`**, breaking all `/brand/marra-*.png` assets in containers. |
| 2 | PostgreSQL production readiness | **WARNING / NOT VERIFIED (Live PG16)** | Static review + local PGlite RLS tests (`8/8`) | `pg.Pool` (`max: 10`, `statement_timeout: 15000`, `connectionTimeoutMillis: 5000`, pool error handler) and 6 ordered migrations (`0001`–`0006`) are solid; **not yet tested against live `postgres:16-alpine` container** (Docker Engine inactive locally). |
| 3 | Environment variable management | **WARNING** | Static review (`deploy/.env.prod.example`, `docker-compose.prod.yml`) | Secrets cleanly separated from Git; `APP_URL` required in prod. Minor drift: `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME` is not passed as a Docker `build-arg` (defaults safely to `Xabibullayev_007`); `SESSION_SECRET` is required in compose even though sessions are opaque DB-hashed tokens (harmless, document clearly). |
| 4 | Session and cookie security | **PASS (Local/Code) / NOT VERIFIED (Live HTTPS)** | Code review (`session.ts`) + unit + E2E tests | 32-byte CSPRNG opaque tokens stored strictly as SHA-256 hashes in `user_sessions`, 14-day TTL, `HttpOnly`, `SameSite=Lax`, dynamic `Secure` via `X-Forwarded-Proto: https`, full revocation on password reset / suspension / deactivation. Live browser HTTPS `Secure` flag awaits VPS cutover. |
| 5 | Authentication & authorization | **WARNING (Onboarding Gap)** | Code review + Vitest (`52/52`) + E2E (`8/8`) | RBAC (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`, `GUEST`) and `scrypt` password hashing are verified. **Warning:** `/register` (`POST /api/bank-applications`) does not send an email-verification token or approval/rejection notification email; `scripts/bootstrap-admin.ts` defaults `ADMIN_NAME` to `"BSL Super Administrator"`. |
| 6 | API security & rate limiting | **PASS (Single-Node) / WARNING (Minor)** | Code review + unit + E2E tests | Same-origin CSRF (`verifySameOrigin`), bounded JSON (`readBoundedJson` 64 KB), Zod 4.6.7 validation, magic-byte logo upload check, IP + email rate limiting (in-memory fine for 1 VPS; Redis option ready for >1 replica). Minor inconsistency: `POST /api/admin/applications/[id]` uses `request.json()` instead of `readBoundedJson()` (mitigated by `SUPER_ADMIN` auth + Caddy 3 MB cap). |
| 7 | Database access controls & RLS | **PASS (15 Tables) / WARNING (2 Auth Tables)** | Static SQL audit (`0002`–`0006`, `init-roles.sql`) + `rls-restricted-role.test.ts` (`8/8`) | Least-privilege `bsl_app` (`NOSUPERUSER NOBYPASSRLS`) + `bsl_migrator` + `bsl_backup_reader` properly split. **15 tenant/tournament/token/governance tables enforce RLS** (`audit_logs` append-only). **Honest nuance:** `users` and `user_sessions` rely on application-layer checks (`requireAuth`, `withAuthSystemTransaction`) rather than DB-level RLS. |
| 8 | Error handling & logging | **PASS (Local)** | Code review (`http.ts`, `health/route.ts`) + unit tests | Structured non-secret error codes logged to stdout/stderr; DB outages map cleanly to `503` without leaking credentials/ports; Docker `json-file` log rotation (`10m × 5`) configured. |
| 9 | Backup & restore procedures | **WARNING / NOT VERIFIED (Live PG16)** | Static script review + disposable PGlite drill (`security-audit-and-recovery.test.ts`) | `backup-postgres.sh`, `offsite-sync.sh`, `restore-verify.sh`, and `rollback.sh` are well-structured with SHA-256 + GPG encryption. **Mismatch found:** `backup-postgres.sh` defaults `BACKUP_DIR` to `/var/backups/bsl/postgres`, whereas `offsite-sync.sh` defaults to `/var/backups/bsl` (`-maxdepth 1`) — works when `.env.prod` exports `BACKUP_DIR=/var/backups/bsl`, fails if scripts run with defaults. Live `pg_dump`/`pg_restore` drill not yet executed on PG16. |
| 10 | Performance & resources | **PASS (Local Benchmark)** | Measured 20-concurrent-user localhost benchmark (`360` reqs, `0` errors) | Single `2 vCPU / 4 GB RAM` Tashkent VPS comfortably handles pilot traffic (2–10 banks, 50–200 matchday spectators) with wide headroom (see §10). |
| 11 | Monitoring & health checks | **WARNING (Not Connected Yet)** | Code review (`GET /api/health`) + local test (`200 OK`) | `/api/health` (`SELECT 1`, `Cache-Control: no-store`) and Docker/Caddy healthchecks exist, but external uptime alerting (UptimeRobot/Better Stack → Telegram/email) and disk/backup failure alerts are not provisioned yet. |
| 12 | Existing Docker & Caddy config | **BLOCKED (Dockerfile `public/`) / PASS (Compose Syntax)** | `docker compose config --quiet` (exit `0`) + static review | `docker-compose.prod.yml` syntax valid, non-root UID 1001, read-only rootfs, `cap_drop: ALL`, loopback-only PG `127.0.0.1:5432`, Caddy auto-TLS + HSTS + header overwrite. **Blocked by missing `COPY public ./public` in `Dockerfile`** and outdated `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` references (`banksportsleague.uz`, `migrations_applied: 5` instead of `6`). |

---

## 2. Verified Working Capabilities

Verified locally on commit `fbbda9b` (all executed live during Mission 16):
- **Core Platform:** Public homepage, tournaments directory & detail pages (group standings, tiebreak detection/resolution, knockout bracket, penalty shootouts), match pages (live status, events), verified bank directory & profiles, seasonal rankings with single-award completion lock.
- **Role Dashboards:** Bank Manager (`/dashboard`, `/dashboard/teams`, `/dashboard/applications`), Tournament Organizer (`/organizer` — create/edit/manage/complete/archive/cancel/restore/remove teams & roster players), Super Admin (`/admin` — bank application approval/rejection, direct bank creation, invitations, user activation/deactivation, seasons, venues, tournament oversight, append-only audit log).
- **Security & UX Controls:** Password visibility toggles (RU/UZ), link-only Telegram support (`https://t.me/Xabibullayev_007`, configurable via `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME`), complete 9-step local password recovery workflow (SHA-256 token hash, 60-min TTL, replay `409`, expiration `410`, full session revocation), Russian + Uzbek (`O‘RQ-1184`) localization, official MARRA visual identity & self-hosted `Manrope` + `JetBrains Mono` typography (`0` missing RU/UZ glyphs).

---

## 3. Remaining Issues Classified by Priority (P0 / P1 / P2)

### P0 — Launch Blockers (MUST resolve before accepting real users)

| ID | Blocker | Impact | Required Action (Requires Owner Approval) |
|---|---|---|---|
| **P0-1** | **`marra.uz` is already registered by a third party** (ACTIVE until `24-Jul-2027`) | Cannot point DNS or issue HTTPS certificates for `marra.uz` | Decide whether to negotiate acquiring `marra.uz` OR register an available `.uz` domain (e.g. `marrasport.uz`, `marraleague.uz`, `playmarra.uz`). |
| **P0-2** | **`Dockerfile` does not copy `public/`** (`Dockerfile` lines 20–26, 55–57) | Every `/brand/marra-*.png` logo, favicon, and OG image will return `404` in production Docker | Approve 2-line `Dockerfile` patch adding `COPY public ./public` in `builder` and `runner`, then test with real `docker build` + container smoke check. |
| **P0-3** | **No live Uzbekistan VPS, PostgreSQL 16, or HTTPS provisioned** | Site exists only on developer localhost | Purchase 1 Tashkent VPS (`2 vCPU / 4 GB RAM`), configure DNS `A` records, run `init-roles.sql`, apply migrations `0001`–`0006`, verify Caddy HTTPS + live `restore-verify.sh` drill. |
| **P0-4** | **No live external SMTP service or sender domain DNS (SPF/DKIM/DMARC)** | Real users cannot receive password reset or invitation emails | Provision transactional SMTP (AWS SES `eu-central-1` or Brevo EU), verify sender domain SPF/DKIM/DMARC, configure `deploy/.env.prod`, and verify delivery to Gmail + corporate `.uz` bank mail. |
| **P0-5** | **Legal / Privacy baseline absent (Privacy Notice + Operator Identity + Participant Consent)** | Legal and bank-infosec risk under Uzbekistan Law ZRU-547 / ZRU-1125 | Publish RU/UZ Privacy Notice, confirm legal operator entity (LLC/NGO/individual entrepreneur), review public `"Official/Verified"` wording with counsel, and include employee roster consent in bank pilot terms. |

### P1 — Strongly Recommended Before First Real Bank Pilot

| ID | Issue | Impact | Recommended Resolution |
|---|---|---|---|
| **P1-1** | **No email verification or approval/rejection email on `/register` (`POST /api/bank-applications`)** | Self-registered bank reps are not automatically notified when approved, and unverified emails can submit `PENDING` requests | For the 2–3 bank pilot: onboard pilot banks via `/admin` **Invitation** (`/invite/[token]`, which verifies email ownership via single-use token!) OR verify out-of-band via phone/Telegram; add approval/rejection emails before opening unrestricted public registration. |
| **P1-2** | **`backup-postgres.sh` vs `offsite-sync.sh` default `BACKUP_DIR` mismatch** (`/var/backups/bsl/postgres` vs `/var/backups/bsl`) | Off-server sync would fail if cron runs without explicit `BACKUP_DIR=/var/backups/bsl` | Standardize both scripts to `/var/backups/bsl` when owner approves deployment prep edits (and always source `deploy/.env.prod` in cron). |
| **P1-3** | **`scripts/bootstrap-admin.ts` defaults `ADMIN_NAME` to `"BSL Super Administrator"`** and does not auto-switch to `MIGRATION_DATABASE_URL` | Cosmetic drift if `ADMIN_NAME` is omitted; works today only because `users` has no RLS | Pass explicit `ADMIN_NAME` at bootstrap; update default string to `"MARRA Super Administrator"` and run inside `withTenantTransaction` (`SUPER_ADMIN`) on approval. |
| **P1-4** | **Public-facing wording implies formal regulatory/official league status** (`"Официальные турниры"`, `"Официальный сезонный рейтинг"`, `"Лицензия ЦБ РУз"`) | Commercial banks' legal/compliance teams may object if MARRA appears to claim Central Bank or federation endorsement | Review exact wording table in §9.3 and approve accurate phrasing before public bank outreach. |
| **P1-5** | **External uptime monitoring + backup-failure alerting not provisioned** | 2-person team won't know immediately if VPS, DB, TLS, or nightly backup fails | Configure free external monitor (UptimeRobot / Better Stack polling `GET /api/health` every 5 min → Telegram/email) + cron failure notification. |
| **P1-6** | **Update `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` & `Dockerfile` `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME` build arg** | Runbook still lists `banksportsleague.uz` and `migrations_applied: 5` (now `6`); Telegram override requires Docker `ARG` | Update runbook to MARRA + confirmed domain + `6` migrations prior to VPS rollout. |

### P2 — Can Safely Wait Until After First Successful Bank Tournament

| ID | Item | Why It Can Wait |
|---|---|---|
| **P2-1** | Add DB-level RLS to `users` and `user_sessions` tables (defense-in-depth beyond existing app-layer RBAC + `bsl_app`) | All 15 tenant/tournament/token tables already enforce RLS; `users`/`user_sessions` are never directly exposed to untrusted SQL. |
| **P2-2** | Redis-backed distributed rate limiting (`BSL_RATE_LIMIT_BACKEND=redis`) | Single-node in-memory rate limiter is completely accurate while running 1 `web` container on 1 VPS. |
| **P2-3** | Automated session/token cleanup cron (purge expired `user_sessions` / `password_reset_tokens` > 90 days) | Tiny pilot row volume (< 5,000 rows/year); safe to add after Season 1. |
| **P2-4** | Multi-industry categories (insurance, corporate leagues, universities) & manual Bézier SVG master logo | Explicitly out of scope for bank pilot; do not dilute focus before winning first 2–3 banks. |
| **P2-5** | Wrap `POST /api/admin/applications/[id]` with `readBoundedJson()` for complete route uniformity | Already protected by `SUPER_ADMIN` auth + Caddy `3MB` edge cap. |

---

## 4. Domain & DNS Preparation (`marra.uz`)

### 4.1 Authoritative `.uz` WHOIS Findings (Checked `2026-11-22 04:07 +0500` via `whois.cctld.uz:43`)

| Domain | Authoritative `whois.cctld.uz` Status | Registrar / Dates | Practical Meaning |
|---|---|---|---|
| **`marra.uz`** | **REGISTERED — `ACTIVE`** | Registrar: `SUVAN NET` · Created: `23-Jul-2017` · Updated: `29-Jun-2025` · Expires: `24-Jul-2027` · NS: `ns1.ahost.uz`, `ns2.ahost.uz` | **NOT available for standard registration.** Even though DNS resolution currently fails (`nslookup Server failed` — inactive website), an independent third party owns and renewed it through July 2027. |
| `marrasport.uz` | **NOT FOUND IN DATABASE** *(Available at check time)* | — | Cleanest direct fallback for a sports platform (~27,000 UZS/yr). |
| `marraleague.uz` | **NOT FOUND IN DATABASE** *(Available at check time)* | — | Strong corporate/league fallback (~27,000 UZS/yr). |
| `marraliga.uz` | **NOT FOUND IN DATABASE** *(Available at check time)* | — | Localized RU/UZ-friendly fallback (~27,000 UZS/yr). |
| `playmarra.uz` | **NOT FOUND IN DATABASE** *(Available at check time)* | — | Short modern sports fallback (~27,000 UZS/yr). |
| `marra.com.uz` | **NOT FOUND IN DATABASE** *(Available at check time)* | — | Secondary sub-zone (~35,000 UZS/yr; apex `.uz` is strongly preferred). |

*(Privacy note: personal contact details of the third-party `marra.uz` registrant are intentionally omitted from this report. Availability of fallback domains must be re-confirmed live at purchase time; no domain was purchased.)*

### 4.2 Accredited `.uz` Registrars & Verified Published Pricing
- **aHost (`ahost.uz`):** `27,000 UZS/yr` registration & renewal (~$2.25/yr), free transfer.
- **BillurCOM (`billur.com`):** `27,000 UZS/yr` registration & renewal (`.com.uz` `35,000 UZS/yr`).
- **Uztelecom / UzCloud (`uztelecom.uz` / `uzcloud.uz`):** `~25,000–32,000 UZS/yr` (confirm VAT inclusion).
- **Renewal & Governance Rules:** Register strictly under the founding team's official account (ideally legal entity once incorporated), enable registrar 2FA, lock transfers, and set calendar reminders **60 and 30 days before expiry** (prefer 2–3 year prepayment if supported — costs < $7 total!).

### 4.3 Required DNS & HTTPS Configuration (After Domain Selection + VPS Provisioning)
- `A` `@` → `<VPS_IPV4>` and `A` `www` → `<VPS_IPV4>` (Caddy automatically `308`-redirects `www` → apex and issues Let's Encrypt TLS via ACME HTTP-01 + HSTS `max-age=31536000; includeSubDomains`).
- `CAA` `@` → `0 issue "letsencrypt.org"`.
- `TXT` `@` (SPF), `CNAME`/`TXT` `<selector>._domainkey` (DKIM), `TXT` `_dmarc` (`p=quarantine`, later `p=reject`), plus `MX` if receiving `ops@` / `dmarc@` mail.

### 4.4 Uzbekistan Trademark & Name-Conflict Checklist (**LEGAL CLEARANCE NOT VERIFIED**)
- **Important:** Domain availability does **NOT** grant trademark rights, and **"marra"** is a common Uzbek dictionary word meaning *"finish line / goal"* (which may affect distinctiveness examination under Uzbek trademark law and increases potential conflicts with existing local marks or channels!).
- Before investing heavily in print/marketing or signing corporate bank contracts:
  1. Conduct a preliminary + attorney-assisted trademark search at the **Intellectual Property Center of the Ministry of Justice of Uzbekistan** (`https://im.adliya.uz`) and WIPO Madrid Monitor (designating `UZ`).
  2. Check **Nice Classes 41** (sporting & cultural activities, organization of sports competitions) and **42 / 9** (SaaS tournament software platform).
  3. Search ALL script variants: Latin **`MARRA`**, Cyrillic **`МАРРА`**, and closely similar phonetic/visual variants.
  4. Verify whether existing online media/channels using "Marra.uz" hold any registered trademark in Class 41/42.
  5. Note: Current MARRA logo is raster-derived (`MARRA_v1_brand_assets.zip` `README.txt` caution) — commission a clean manual vector master before trademark filing.

---

## 5. Uzbekistan Hosting Analysis

### Evaluation of Existing Deployment Stack (`Docker Compose + Caddy 2 + PostgreSQL 16 + Next.js Standalone`)
**Verdict: APPROPRIATE & OPTIMAL for a 2-person team on a \$100–\$200 initial budget.**
- Eliminates managed-DB surcharges ($15–$50/mo) and Vercel/PaaS vendor lock-in while keeping 100% of primary data inside Tashkent.
- Single `docker compose` file manages TLS renewal (Caddy 2), PostgreSQL 16 (loopback-only), non-root Next.js web runtime, and isolated `ops` migrations — simple enough for 2 founders to operate and recover in < 30 minutes.
- Scales vertically in-place (`2 vCPU/4 GB` → `4 vCPU/8 GB`) and can later split PostgreSQL to a dedicated node or add Redis rate limiting (`BSL_RATE_LIMIT_BACKEND=redis`) without rewriting application code.

### Verified Uzbekistan Tashkent VPS Provider Comparison (`2 vCPU / 4 GB RAM / 1 IPv4`)

| Criterion | **Option A: ServerPlus (`serverplus.uz`)** | **Option B: MyCloud (`mycloud.uz` / `mcvps.uz`)** | **Option C: aHOST (`ahost.uz`)** |
|---|---|---|---|
| **Location & Network** | Tashkent Tier III DC · 100 Mbps + Basic DDoS + TAS-IX/UZ-IX | Tashkent DC · 100 Mbps free TAS-IX/UZ-IX + Internet | Tashkent DC · 100 Mbps Internet & TAS-IX |
| **Matched Plan** | **Universal Start** (`2 vCPU / 4 GB RAM / 80 GB SSD / 1 IPv4`) | **Custom / Company Website** (`2 vCPU / 4 GB RAM / 60 GB SSD / 1 IPv4`) | **VDS Cloud 200** *(fixed tier jumps to `4 vCPU / 4 GB / 200 GB SSD`)* |
| **Published Price *(verify VAT on final checkout)*** | **295,000 UZS/mo** (~$24.55/mo) *(published plan; hourly billing also available + 100,000 UZS welcome test credit)* | **300,000 UZS/mo** (~$24.97/mo; exact published unit rate `10,000 UZS/day`, or `270,000 UZS/mo` with 40 GB SSD) | **590,000 UZS/mo** (~$49.11/mo; scheduled increase to **767,000 UZS/mo** Dec 1, 2026) |
| **Native S3 Object Storage** | **Yes** (Tashkent S3-compatible bucket) | No (high per-GB daily snapshot rates) | No |
| **Local Payment & B2B Docs** | Local UZ billing & B2B invoicing | Uzcard, Humo (Click/Payme/Uzum), B2B wire | Local UZ billing & B2B invoicing |
| **Best Fit for MARRA** | **Strong Primary OR Secondary S3 Backup** (80 GB SSD + Tier III + 100k UZS test credit) | **Strong Primary VPS** (transparent unit billing, easy vertical slider scaling) | Over-provisioned & 2× costlier for initial pilot |

**Recommended Dual-Provider Topology (Avoids Single-Provider Data Loss):**
- **Primary VPS:** **MyCloud (`2 vCPU / 4 GB / 60 GB SSD`, 300k UZS/mo)** *or* **ServerPlus `Universal Start` (`2 vCPU / 4 GB / 80 GB SSD`, 295k UZS/mo)** — confirm final VAT-inclusive invoice on both portals before paying!
- **Encrypted Off-Server Backup Target (different provider from VPS!):** **ServerPlus S3** or **UzCloud S3** in Tashkent (~22,500 UZS/mo for 50 GB), OR **Backblaze B2 EU-Central** (< $0.35/mo under Resolution No. 415 #33 Netherlands) / **Hetzner Storage Box BX11** (€3.20/mo Germany, Resolution 415 #15) — strictly GPG-encrypted via `offsite-sync.sh`.

---

## 6. Estimated Monthly & Initial Launch Costs (Mapped to \$100–\$200 Budget)

*(Reference rate ~`12,014 UZS / 1 USD`; includes conservative +12% VAT contingency on Uzbekistan VPS until final invoice confirms VAT status. Clearly separates verified published prices from estimates.)*

| Cost Component | **Lean Pilot (Recommended for \$100–\$200 Budget)** | **Standard Pilot (Turnkey SMTP UI)** | Pricing Basis |
|---|---:|---:|---|
| Tashkent VPS (`2 vCPU / 4 GB / 60–80 GB SSD + IPv4`) | 295k–300k UZS (~$24.6–$25.0/mo) | 300k UZS (~$25.0/mo) | **Verified published** (ServerPlus / MyCloud) |
| +12% VAT Contingency *(if excluded on invoice)* | +36k UZS (~$3.0/mo) | +36k UZS (~$3.0/mo) | **Estimate / buffer** |
| `.uz` Domain (1-year upfront) | 27k–32k UZS/yr (~$2.50 upfront; ~$0.21/mo) | 27k–32k UZS/yr (~$2.50 upfront) | **Verified published** (aHost / BillurCOM / Uztelecom) |
| Encrypted Off-Server Backups (10–50 GB) | ~$0–$1.90/mo (UZ S3 ~22.5k UZS or B2 EU free <10 GB) | ~$1.90/mo (50 GB UZ S3) | **Published unit estimate** |
| Transactional SMTP (< 500 emails/mo) | **$0–$0.50/mo** (AWS SES `eu-central-1` or Brevo Free) | **$9.00/mo** (Brevo Starter EU, no branding) | **Verified published** |
| HTTPS (Let's Encrypt) + Uptime Monitor (UptimeRobot Free) | **$0** | **$0** | **Verified free** |
| **Total Monthly Recurring (Conservative incl. VAT)** | **~$28–$30 / month** (~335k–360k UZS) | **~$39 / month** (~469k UZS) | — |
| **Day-1 Cash Needed (Domain + Month 1)** | **~$31–$33** | **~$42** | Fits **well inside \$100–\$200** |
| **3-Month Runway (Full First Pilot Season)** | **~$87–$93** | **~$120** | Leaves **\$80–\$113 buffer** |
| **6-Month Runway** | **~$171–$183** | **~$237** | Lean Pilot fits **6 full months** in \$200! |

*(Note: If the owner decides to purchase `marra.uz` from its current holder on the private aftermarket instead of registering an available `.uz` domain, that acquisition price is **unknown/unestimated** and could exceed the entire \$100–\$200 budget.)*

---

## 7. Production Database Preparation & Data Safety

- **Zero Demo Data Leakage:** `Dockerfile` `ops` and `runner` stages explicitly exclude `scripts/seed-dev.ts` and `scripts/seed-demo.ts`. Production starts on a clean `bsl_production` PostgreSQL 16 database — **zero synthetic banks, accounts, demo passwords, or demo tournaments are ever imported.**
- **Migration Ordering & Compatibility:** All 6 migrations in `supabase/migrations/` (`0001_initial_schema.sql` through `0006_tournament_archive_and_removal_rls.sql`) execute sequentially in sorted order via `scripts/migrate.ts` using `MIGRATION_DATABASE_URL` (`bsl_migrator`), tracking versions in `schema_migrations`. Migrations are **forward-only**.
- **Least-Privilege Roles (`deploy/postgres/init-roles.sql`):**
  - `bsl_migrator` — schema DDL only during explicit `--profile ops` migration runs.
  - `bsl_app` (`NOSUPERUSER NOBYPASSRLS`, inherits `bsl_app_runtime`) — web runtime only; cannot bypass RLS, cannot modify schema, cannot UPDATE/DELETE `audit_logs`.
  - `bsl_backup_reader` (`SELECT`-only + `BYPASSRLS` strictly for consistent `pg_dump`).
  - Every role MUST receive a distinct 32-byte random password (`openssl rand -hex 32`), completely separate from local dev/demo.
- **Initial Admin Provisioning:** Run `npm run db:bootstrap-admin` once via `--profile ops` with interactive `read -s` (never in shell history) using a real founder corporate email and 14+ char unique password. *(Note P1-3: supply explicit `ADMIN_NAME` so it does not default to `"BSL Super Administrator"`.)*
- **Backup, Restore & Retention:**
  - Nightly cron at `03:15 Asia/Tashkent`: `backup-postgres.sh` (custom-format `pg_dump` + `/var/lib/bsl/uploads/banks` tar + SHA-256 + GPG encryption with **public key only on VPS**, private key stored offline!) → `offsite-sync.sh` (`rclone` copying `*.gpg` only).
  - **Mandatory Pre-Launch Gate:** Run `deploy/scripts/restore-verify.sh` on a real PostgreSQL 16 dump BEFORE inviting the first real bank, verifying `migrations_applied = 6`, `roles_count = 4`, and clean exit code `0`.
  - **Data Retention & Deletion Policy (Define Before Launch):** Retain active competition records & `audit_logs` per league rules; purge expired `user_sessions`/`password_reset_tokens`/`invitations` after 90 days; honor bank/player deletion or anonymization requests via defined admin procedure without corrupting historical match scores (use existing non-destructive archival & player archiving!).

---

## 8. Real User Registration & Email Audit (9-Step Bank Rep Journey)

| Step | User Action | Current Production Readiness | Localhost / Demo Dependencies or Gaps Found |
|---|---|---|---|
| 1 | Open MARRA in public browser | **BLOCKED** | Needs domain (`marra.uz` taken), Tashkent VPS, Caddy HTTPS, and `Dockerfile` `COPY public ./public` fix. |
| 2 | Registration (`/register`) | **PASS (Functional)** | Works (`POST /api/bank-applications`, Zod validated, rate-limited 10/10min/IP, unique PENDING email). |
| 3 | Email verification | **WARNING — NOT IMPLEMENTED** | `/register` does **not** send an email verification link before creating a `PENDING` application; approval blindly sets `email_verified_at = NOW()`. |
| 4 | Bank application submission | **PASS (Functional)** | Stored cleanly as `PENDING`, audit-logged (`BANK_APPLICATION_SUBMITTED`), but **sends no email alert to Super Admin**. |
| 5 | Administrator approval (`/admin`) | **PASS (Functional)** | Atomic `FOR UPDATE` creates `VERIFIED` bank + `BANK_MANAGER` user, but **sends no approval/rejection email to the applicant**. |
| 6 | Login (`/login`) | **PASS (Local)** | `scrypt` + DB session + `HttpOnly`/`SameSite=Lax`/`Secure` (over HTTPS via `X-Forwarded-Proto`). |
| 7 | Team & roster creation (`/dashboard/teams`) | **PASS (Local)** | Full CRUD + player archive + bank-scoped RLS. |
| 8 | Tournament application (`/dashboard/applications`) | **PASS (Local)** | Roster min/max checks, withdraw/re-apply, organizer approval. |
| 9 | Password reset (`/forgot-password` → `/reset-password/[token]`) | **BLOCKED (No Live SMTP)** | Token crypto, 60-min TTL, single-use `409`, expiry `410`, and session revocation are verified locally, **but `MAIL_TRANSPORT` defaults to `"sink"` (local JSON files) — zero external email delivery yet.** |

### Real SMTP Implementation Checklist (Do NOT Activate Without Owner Credentials)
- [ ] **Provider Selected:** Amazon SES (`eu-central-1` Frankfurt, Resolution 415 #15, ~$0.10–$0.16/1k emails) OR Brevo EU (France, Resolution 415 #14, Free/Starter $9/mo).
- [ ] **Verified Sender Domain:** e.g. `noreply@<confirmed-marra-domain>` (never `@gmail.com` or `@bsl.local`).
- [ ] **SPF Record:** `TXT @` authorizing strictly the chosen SMTP provider (`~all` or `-all`).
- [ ] **DKIM Signing:** Provider CNAME/TXT DKIM keys published and verified `PASS` in provider dashboard.
- [ ] **DMARC Policy:** `TXT _dmarc` starting at `v=DMARC1; p=quarantine; rua=mailto:dmarc@<domain>; adkim=s; aspf=s`, upgrading to `p=reject` after 14 days of clean reports.
- [ ] **TLS Enforcement:** Port `587` (`SMTP_SECURE=false` with STARTTLS) or `465` (`SMTP_SECURE=true` implicit TLS); verify VPS outbound port 587/465 is unblocked by provider firewall.
- [ ] **Secure Credentials:** Store `SMTP_USER` / `SMTP_PASS` exclusively in root-owned `0600` `deploy/.env.prod` on the VPS — never commit to Git, never log in stdout.
- [ ] **Live Deliverability Test (Before Pilot):** Send real Invitation (`/admin`) AND Password Reset (`/forgot-password`) to (a) a Gmail inbox, (b) a Microsoft 365 / Outlook inbox, and (c) at least one real Uzbekistan commercial bank corporate inbox; confirm **SPF=PASS, DKIM=PASS, DMARC=PASS**, inbox placement (not spam), and working `https://<domain>/...` links.

---

## 9. Security, Compliance & Public Wording Findings

### 9.1 Application Security Audit Summary
- **Access Control & Privilege Escalation:** **PASS (Local)** — Verified via `rls-restricted-role.test.ts` (8/8), `tournament-removal-and-archive.test.ts` (3/3), and Playwright E2E Test 2 & Test 7 (cross-bank tampering, guest/manager escalation, organizer cross-tournament writes, and organizer user deactivation all blocked with `403`/RLS).
- **Auth Abuse & Rate Limiting:** **PASS (Single-Node)** — `scrypt` hashing with bounded parameter validation, per-IP and per-email rate limits on login (`10/10m`), forgot-password (`10/10m IP`, `5/15m email`), bank applications (`10/10m`).
- **CSRF, XSS & SQL Injection:** **PASS** — `verifySameOrigin` on all mutating routes; strict CSP + `isSafeHttpUrl` blocking `javascript:`/`data:` URLs; 100% parameterized SQL queries (`$1, $2...`) with zero raw string interpolation of user input.
- **Password Recovery Tokens:** **PASS** — 32-byte CSPRNG, SHA-256 hash-only DB storage, 60-min expiry, supersedes prior unused tokens, atomic `FOR UPDATE` single-use, full cross-device session revocation, rollback on SMTP failure, `Cache-Control: no-store`.
- **HTTPS, Cookies, Audit Logs, Error Messages, Secrets & Dependencies:** **PASS (Code/Local)** — Caddy HSTS + header overwrite; `HttpOnly`/`SameSite=Lax`/`Secure`; append-only `audit_logs`; generic client error responses; `0` committed secrets; `npm audit` and `npm audit --omit=dev` both **`0` vulnerabilities**.

### 9.2 Uzbekistan Personal Data Compliance Checklist (**LEGAL ADVICE REQUIRED — DO NOT CLAIM FULL COMPLIANCE**)
- **Applicable Framework:** Uzbekistan Law No. **ZRU-547** ("On Personal Data"), as amended by **Law No. ZRU-1125** (March 26, 2026) and **Cabinet of Ministers Resolution No. 415** (July 29, 2026).
- **Data Inventory Stored by MARRA:** Corporate representative names, work emails, work phones, job titles, `scrypt` password hashes; player full names, birth years (year only — no full DOB, no passport, no PINFL/JSHSHIR, no player photos); session IPs/user-agents; bank profiles & sports stats. **No biometric, genetic, or telecom-subscriber data is collected.**
- **Data Localization & Cross-Border Safeguards:** Primary VPS + PostgreSQL 16 hosted inside **Tashkent, Uzbekistan** keeps all core data local. Using EU-hosted SMTP (Germany/France) or EU encrypted backups falls under Resolution No. 415's approved 49 adequate-protection jurisdictions; secondary Uzbekistan S3 avoids cross-border backup transfers completely.
- **Mandatory Items Requiring Qualified Uzbekistan Legal Counsel Before Public Launch:**
  1. Confirm the legal entity acting as Personal Data Operator (LLC / NGO / sole proprietor) and verify whether State Register database notification is required under amended Article 20 of ZRU-547.
  2. Approve bilingual **RU + UZ (`O‘RQ-1184`) Privacy Policy & Terms of Use** linked in the footer and `/register` (including explicit consent acknowledgment).
  3. Define Data Controller vs Data Processor roles in the **Pilot Bank Participation Agreement** so each participating bank confirms it has employee consent before publishing players' full names and birth years on public match/roster views.
  4. Document the **24-hour / 72-hour breach reporting workflow** to the Ministry of Internal Affairs (Department of Migration and Personalization) as required under Resolution No. 415.
  5. Confirm whether any pilot bank requires vendor infosec review under Central Bank of Uzbekistan (CBU) outsourcing guidelines.

### 9.3 Public-Facing Wording Risk Review *(Advisory Only — Approved UI NOT Modified)*
Commercial banks in Uzbekistan operate under strict Central Bank (CBU) oversight and reputational compliance. Several current UI strings could unintentionally imply formal state, Central Bank, or sports-federation endorsement before such partnerships exist:

| Current String (`src/i18n/ru.ts`, `uz.ts`, `layout.tsx`) | Risk | Recommended Accurate Alternative (For Owner Approval) |
|---|---|---|
| `"Официальные корпоративные и межбанковские турниры Узбекистана"` / `"Özbekistondagi rasmiy korporativ va banklararo turnirlar"` | `"Официальные"` / `"Rasmiy"` may imply official sanction by CBU, Banking Association, or Uzbekistan Football Association. | `"Корпоративные и межбанковские турниры Узбекистана"` / `"Özbekistondagi korporativ va banklararo turnirlar"` |
| `"Официальная платформа спортивных соревнований в Узбекистане"` (footer) | Implies single state-designated official platform. | `"Платформа для организации спортивных соревнований в Узбекистане"` / `"Özbekistonda sport musobaqalarini taşkil etiş platformasi"` |
| `"Официальный сезонный рейтинг банков Узбекистана"` (`rankingsPage.subtitle`) | Implies an official regulatory or association ranking of banks. | `"Сезонный спортивный рейтинг банков-участников MARRA"` / `"MARRA iştirokçi banklarining mavsumiy sport reytingi"` |
| `"Верифицированные банки-участники"` / `"Официальный реестр верифицированных банков"` | `"Верифицированные"` / `"Официальный реестр"` can be misread as financial/regulatory verification rather than platform onboarding check. | `"Подтверждённые банки-участники"` / `"Каталог банков-участников на платформе MARRA"` |
| `"Номер лицензии ЦБ РУз (необязательно)"` (`/register` form) | Asking for CBU license numbers is optional and fine for identification, but make clear it is strictly for confirming organization identity, not regulatory affiliation. | Keep optional, or simplify to `"ИНН / регистрационный номер организации (необязательно)"` when expanding beyond banks. |

---

## 10. Verified Test Results, Local Benchmark & Honest Limitations

### 10.1 Automated Quality Suite (Executed `2026-11-21` on Commit `fbbda9b`)

| Check | Result | Scope & Evidence |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) | Full codebase static type check |
| `npm run lint` (`eslint`) | **PASS** (`0` errors, `0` warnings) | Full codebase lint check |
| `npm run test` (`vitest run`) | **PASS** — **9/9 files, 52/52 tests** | Includes `rls-restricted-role.test.ts` (`8/8`), `security-audit-and-recovery.test.ts` (`3/3` incl. upgrade `0001–0004 → 0005` & disposable backup/restore drill), `onboarding-and-reset.test.ts` (`3/3`), `tournament-removal-and-archive.test.ts` (`3/3`), `security-and-validation.test.ts` (`16/16`) |
| `npm audit --omit=dev` & `npm audit` | **PASS** — `0` vulnerabilities | Production & development dependency trees |
| `npm run build` (`next build --webpack`) | **PASS** (`0` warnings) | Clean production bundle (22 static/dynamic route entries) |
| `docker compose ... config --quiet` | **PASS** (exit `0`) | Static Compose v5.3.0 YAML validation against `.env.prod.example` |
| `npx playwright test` (against built server on `127.0.0.1:3006`) | **PASS** — **8/8 suites** (`59.6s`) | Full public routes, MARRA logo & Manrope/Uzbek `Ğ`/`ğ` checks, `390/768/1280/1920px` zero overflow, RBAC & cross-bank isolation, tournament lifecycle, onboarding, password visibility, archival/removal, Telegram support, local password recovery |

### 10.2 Measured Local Performance & Concurrency Benchmark (20 Concurrent Users on `127.0.0.1:3006`)
*Environment:* Built Next.js 16 production server backed by single-process embedded **PGlite WASM** (isolated `.data/bsl-m16-audit-pg`).

| Workload | Total Reqs | Errors | p50 Latency | p95 Latency | Max Latency |
|---|---:|---:|---:|---:|---:|
| `GET /api/health` (20 concurrent × 3) | 60 | **0** | `29.2 ms` | `50.2 ms` | `56.3 ms` |
| `GET /api/rankings` (20 concurrent × 3) | 60 | **0** | `36.9 ms` | `65.7 ms` | `72.0 ms` |
| `GET /api/banks` (20 concurrent × 3) | 60 | **0** | `49.3 ms` | `87.3 ms` | `93.9 ms` |
| `GET /api/tournaments` (20 concurrent × 3) | 60 | **0** | `55.0 ms` | `106.1 ms` | `118.3 ms` |
| `GET /rankings` SSR (20 concurrent × 2) | 40 | **0** | `236.1 ms` | `259.4 ms` | `259.8 ms` |
| `GET /tournaments` SSR (20 concurrent × 2) | 40 | **0** | `257.6 ms` | `293.9 ms` | `294.4 ms` |
| `GET /` SSR Homepage (20 concurrent × 2) | 40 | **0** | `570.0 ms` | `574.5 ms` | `575.5 ms` |
| `POST /api/auth/login` (`scrypt`) | 3 | **0** | `14.4 ms` | — | `51.8 ms` |
| `POST /api/bank-applications` (`201`) | 1 | **0** | `53.3 ms` | — | `53.3 ms` |
| `POST /api/matches/[id]/result` (`200`, atomic standings recompute) | 1 | **0** | `17.3 ms` | — | `17.3 ms` |
| Graceful error checks (invalid UUID / unauth admin POST) | 2 | Clean `404` / `401` | — | — | — |

**Measured vs Production Projection:**
- **Measured:** Zero dropped requests across 360 concurrent local requests (`100%` success). On single-threaded PGlite WASM, multi-query SSR (`GET /`) serializes queries (`~570 ms` under 20 simultaneous hits).
- **Estimated Production (`2 vCPU / 4 GB RAM` + Native PostgreSQL 16 + `pg.Pool(max: 10)`):** Native multi-process PostgreSQL 16 executes read queries in true parallel; expected SSR latency at 20 concurrent users is significantly faster (`< 100–200 ms` est., **NOT VERIFIED** until live VPS testing). Memory budget (`postgres: 1024 MB` + `web: 1536 MB` + `caddy: 256 MB` = `2816 MB` max ceiling inside `4096 MB` RAM) leaves `~1.2 GB` for Ubuntu OS & page cache.

### 10.3 Explicit Testing Limitations (**NOT VERIFIED Locally**)
The following could **NOT** be verified on this Windows workstation and MUST be verified before opening live user access:
1. **`docker build` & live container execution** (Docker Desktop engine is stopped on this machine).
2. **Real PostgreSQL 16 `init-roles.sql` + `pg_dump` / `restore-verify.sh` drill** (`psql` CLI is not installed locally; only PGlite + disposable Node restore drill ran).
3. **Live external SMTP inbox deliverability** to Gmail, Outlook, and Uzbekistan commercial bank mail servers.
4. **Live Let's Encrypt ACME HTTPS issuance, HSTS, and Caddy proxy headers** on a public domain.

---

## 11. Step-by-Step Safe Deployment Plan (When Approved)

1. **Resolve Domain Decision:** Register an available `.uz` domain (e.g. `marrasport.uz`) OR complete verified transfer of `marra.uz`; enable registrar 2FA & lock.
2. **Apply Approved Pre-Deploy Code Fixes:**
   - Patch `Dockerfile` (`COPY public ./public` in `builder` and `runner`) + optional `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME` build arg.
   - Align `backup-postgres.sh` / `offsite-sync.sh` default `BACKUP_DIR` + update `scripts/bootstrap-admin.ts` default name & `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md`.
   - Apply any owner-approved legal Privacy Notice link and `"Official/Verified"` wording refinements.
   - Re-run full verification suite (`typecheck`, `lint`, `vitest`, Playwright E2E, `docker build` smoke test).
3. **Provision Tashkent VPS (`2 vCPU / 4 GB / 60–80 GB SSD`, Ubuntu 24.04 LTS):** Harden SSH (key-only, no root login), enable UFW (`22/limit`, `80`, `443`), `fail2ban`, `unattended-upgrades`, `Asia/Tashkent` timezone, Docker Engine + Compose v2.
4. **Configure DNS & Transactional SMTP:** Point `A` (`@`, `www`) to VPS IPv4; verify SMTP provider SPF/DKIM/DMARC records; populate root-owned `0600` `deploy/.env.prod` with unique 32-byte random secrets.
5. **Initialize PostgreSQL 16 & Least-Privilege Roles:** Start `postgres` only → run `deploy/postgres/init-roles.sql` → verify `bsl_app` has `rolsuper=f, rolbypassrls=f` → run `--profile ops` `npm run db:migrate` (`6` migrations) → run `--profile ops` `npm run db:bootstrap-admin` (never run seed scripts!).
6. **Start `web` + `caddy` & Run Live Smoke Tests:** Verify `GET /api/health` (`200`), HTTPS + HSTS + CSP headers, `/brand/marra-logo-dark.png` (`200`), external port `5432` refused, `HttpOnly`/`Secure` session cookie, live Invitation & Password Reset email delivery to Gmail + bank email, and PNG logo upload persistence across container restart.
7. **Enable Nightly Encrypted Backups, Restore Drill & Uptime Monitor:** Import public GPG key on VPS (private key offline), configure `rclone` secondary storage, install `03:15` cron, run `restore-verify.sh` on a real dump, and enable 5-minute external `/api/health` monitoring alerting both founders via Telegram/email.
8. **Soft-Launch with First 2–3 Pilot Banks** following `docs/MARRA_FIRST_BANK_PILOT_PLAN.md`.

---

## 12. Recovery & Rollback Strategy

- **Application-Only Rollback (< 30 seconds):** Every release is built under a new immutable `BSL_IMAGE_TAG` (e.g., `marra-v1.0.0`, `marra-v1.0.1`). If a release degrades, run `./deploy/scripts/rollback.sh <previous-tag>`, which recreates `web` from the previous local image and polls `/api/health` until healthy.
- **Database / Schema Rollback (5–15 minutes):** Because SQL migrations (`0001`–`0006`) are forward-only, ALWAYS run a manual `backup-postgres.sh && offsite-sync.sh` snapshot immediately before any release upgrade. If a migration fails or introduces corruption: (1) `docker compose stop web`, (2) decrypt pre-release `.dump.gpg` using the offline private GPG key, (3) `pg_restore` into `bsl_production` (and restore uploads `.tar.gz` if needed), (4) run `rollback.sh <previous-tag>`, and (5) verify `/api/health` and live login.
- **Full VPS Loss (Disaster Recovery, < 60 minutes):** Provision fresh Ubuntu 24.04 Tashkent VPS → clone Git tag → configure `.env.prod` → pull latest `*.gpg` from secondary off-server backup via `rclone` → decrypt & `pg_restore` + extract `/var/lib/bsl/uploads/banks` → update DNS `A` record → verify Caddy TLS & `/api/health`.

---

## 13. Decisions Requiring Owner Approval

Before any purchase, code edit, or deployment begins, the project owner must decide:

1. **Domain Name:** Register an available `.uz` domain now (`marrasport.uz`, `marraleague.uz`, `marraliga.uz`, or `playmarra.uz` at ~27,000 UZS/yr) OR attempt to negotiate buying `marra.uz` from its current owner?
2. **Primary VPS & Backup Provider:** Approve **MyCloud** (`300k UZS/mo` 60 GB SSD) or **ServerPlus** (`295k UZS/mo` 80 GB SSD `Universal Start`) as primary VPS + independent secondary backup target (other Tashkent S3 or EU B2/Hetzner)?
3. **Transactional SMTP Provider:** Approve **Amazon SES `eu-central-1`** (<$1/mo) or **Brevo EU** (Free → $9/mo Starter)?
4. **Pre-Launch Code Fixes Authorization:** Authorize applying the surgical fixes identified in this audit (`Dockerfile` `COPY public ./public`, `backup-postgres.sh`/`offsite-sync.sh` default `BACKUP_DIR` alignment, `bootstrap-admin.ts` MARRA default, runbook update)?
5. **Public Wording & Legal Privacy Notice:** Approve refining `"Официальные"` / `"Верифицированные"` copy (per §9.3) and confirm the legal operator entity + RU/UZ Privacy Notice text (reviewed with local Uzbekistan counsel)?
6. **Pilot Onboarding Mode:** Approve **Invite-first onboarding** (`/admin` → `/invite/[token]`) for the first 2–3 pilot banks, deferring automated `/register` email-verification & approval-notification emails until before open public registration?
