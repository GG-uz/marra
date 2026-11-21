# Bank Sports League (BSL) — Mission 14: Production Infrastructure Plan & Release Preparation

- **Project:** Bank Sports League (`D:\AI\Bank Sports League`)
- **Frozen MVP v1.0 Baseline:** `c5b46d3` (`main` — Mission 11 complete, Mission 12 manual acceptance 15/15, Mission 13 security audit complete, Mission 13.1 dependency audit `0` vulnerabilities)
- **Mission 14 Deployment Preparation Commit:** `25371bd` (`25371bd3f581121ee279c3ffe2bad110c72d1b10`)
- **Companion Documents:**
  - `docs/PRODUCTION_COST_ESTIMATE.md` — detailed UZS/USD monthly & yearly budget + provider comparison
  - `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` — step-by-step Ubuntu 24.04 LTS + Docker Compose + PostgreSQL 16 + Caddy 2 operator runbook
  - `docs/LAUNCH_READINESS_CHECKLIST.md` — updated pre-launch sign-off checklist
- **Skills Reviewed (Honest Record):** Inspected installed deployment skills (`deployments-cicd`, `create-a-backend`) and confirmed they are Vercel-platform-specific; Uzbekistan single-VPS Docker Compose + PostgreSQL 16 + Caddy 2 architecture was prepared natively without altering BSL's UI, features, or visual design.
- **Restrictions Honored:** No public deployment performed. No paid purchases made. No real user data used. No production secrets committed. `D:\AI\Backups` never touched.

---

## 1. Recommended Provider & Reasons

### Primary Pilot VPS Recommendation: **MyCloud (`mycloud.uz` / `mcvps.uz`, Tashkent)**
Recommended configuration: **`2 vCPU` / `4 GB RAM` / `60 GB SSD` / `1 Public IPv4` / Ubuntu 24.04 LTS**

**Reasons:**
1. **Fully Transparent Published Unit Pricing:** MyCloud publishes exact daily UZS unit pricing (`1,000 UZS/vCPU`, `1,000 UZS/GB RAM`, `50 UZS/GB SSD`, `1,000 UZS/IPv4`) yielding **10,000 UZS/day = 300,000 UZS/month (~$25/mo)** for `60 GB SSD` (or `270,000 UZS/mo` for `40 GB SSD`), eliminating hidden pricing surprises.
2. **Uzbekistan Corporate Billing Readiness:** Accepts Uzcard, Humo (Click, Payme, Uzum, Rahmat), and Uzbekistan B2B bank wire transfers with automated closing accounting documents.
3. **Local Tashkent Connectivity:** Unmetered TAS-IX / UZ-IX peering delivers minimal latency for Tashkent commercial banks and corporate HR/sports coordinators.
4. **In-Place Vertical Scaling:** Allows seamless CPU/RAM/SSD resizing in `mcvps.uz` as tournament participation expands beyond the pilot season.

### Runner-Up / Complementary Provider: **ServerPlus (`serverplus.uz`, Tashkent Tier III DC)**
- ServerPlus offers a Tier III Tashkent data center, NVMe drives, hourly billing, native S3-compatible object storage, and a **100,000 UZS welcome test credit**.
- **Why Runner-Up for Primary Compute:** Exact itemized pricing for `2 vCPU / 4 GB RAM / 60 GB NVMe + IPv4 + VAT` requires an authenticated quote inside the `serverplus.uz` billing calculator rather than static public unit pricing.
- **Recommended Dual-Provider Strategy (Eliminates Single-Provider Failure):** Run the primary VPS on **MyCloud** and push GPG-encrypted off-server backups (`deploy/scripts/offsite-sync.sh`) to an independent Uzbekistan S3 provider (**ServerPlus S3** or **UzCloud S3**, ~350–450 UZS/GB/mo) — or optionally a Germany-hosted **Hetzner Storage Box BX11** (€3.20/mo for 1 TB, explicitly permitted under Resolution No. 415 #15).

---

## 2. Monthly & Yearly Budget Summary

*(Full itemized tables, tax assumptions, and provider notes are in `docs/PRODUCTION_COST_ESTIMATE.md`; CBU reference rate ~12,014 UZS/USD, Uzbekistan standard VAT 12%.)*

| Scenario | Primary VPS | Off-Server Encrypted Backups | Transactional SMTP | Domain `.uz` (amortized) | Monthly Total *(Base / +12% VAT Buffer)* | 12-Month Total *(Base / +12% VAT Buffer)* |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Lean Pilot** | MyCloud 2c/4G/40G SSD + IPv4 | 50 GB UZ S3 (~22.5k UZS) | Amazon SES `eu-central-1` (~$0.50/mo) | 32k UZS/yr (~2.7k/mo) | **301k / 334k UZS** (~$25.1 / $27.8) | **3.66M / 4.06M UZS** (~$305 / $338) |
| **Recommended Standard Pilot** | MyCloud 2c/4G/60G SSD + IPv4 | 50 GB UZ S3 (~22.5k UZS) | Brevo Starter EU ($9/mo) | 32k UZS/yr (~2.7k/mo) | **433k / 469k UZS** (~$36.1 / $39.1) | **5.25M / 5.69M UZS** (~$437 / $473) |
| **Tier III Reserve** | ServerPlus 2c/4G/60G NVMe *(est. ceiling)* | 50 GB UZ S3 (~22.5k UZS) | Postmark Basic ($15/mo) | 32k UZS/yr (~2.7k/mo) | **~655k / 709k UZS** (~$54.6 / $59.1) | **~7.93M / 8.58M UZS** (~$660 / $714) |

---

## 3. Proposed Single-Server Production Architecture

```text
Internet (HTTPS 443 / HTTP 80 -> 308 redirect)
        │
  [UFW Firewall: 22 (rate-limited key-only), 80, 443]
        │
┌───────▼─────────────────────────────────────────────────────────┐
│ Ubuntu 24.04 LTS VPS (Tashkent — 2 vCPU / 4 GB RAM / 60 GB SSD) │
│                                                                 │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ Caddy 2 (caddy:2-alpine, 256 MB cap)                      │  │
│  │ • Auto Let's Encrypt TLS + HSTS + edge 3 MB body limit    │  │
│  │ • Overwrites X-Forwarded-Proto / X-Forwarded-For          │  │
│  └───────────────────────────┬───────────────────────────────┘  │
│                              │ internal Docker network only     │
│  ┌───────────────────────────▼───────────────────────────────┐  │
│  │ BSL Web (Dockerfile runner, non-root UID 1001, 1536 MB)   │  │
│  │ • Next.js 16 Standalone (`server.js`), read-only rootfs   │  │
│  │ • Connects ONLY as `bsl_app` (NOSUPERUSER, NOBYPASSRLS)   │  │
│  │ • `BSL_AUTO_MIGRATE=false`, `/api/health` liveness probe  │  │
│  │ • Persistent bind: /var/lib/bsl/uploads/banks (1001:1001) │  │
│  └───────────────────────────┬───────────────────────────────┘  │
│                              │                                  │
│  ┌───────────────────────────▼───────────────────────────────┐  │
│  │ PostgreSQL 16 (postgres:16-alpine, SCRAM-SHA-256, 1 GB)   │  │
│  │ • Named volume `bsl_pgdata`, 127.0.0.1:5432 loopback only │  │
│  │ • Roles: `bsl_migrator`, `bsl_app`, `bsl_backup_reader`   │  │
│  │ • RLS enforced across all tenant & tournament tables      │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                 │
│  On-demand `ops` profile container: `db:migrate` &              │
│  `db:bootstrap-admin` (excludes seed-dev.ts & seed-demo.ts)     │
│                                                                 │
│  Daily 03:15 Cron: `backup-postgres.sh` (pg_dump + uploads +    │
│  SHA-256 + GPG encrypt) -> `offsite-sync.sh` (rclone *.gpg only)│
└─────────────────────────────────────────────────────────────────┘
```

### Key Architectural Safeguards Built in Mission 14
- **Zero Demo Data / Zero Hardcoded Secrets:** `Dockerfile` explicitly excludes `scripts/seed-dev.ts` and `scripts/seed-demo.ts`; `deploy/docker-compose.prod.yml` requires every secret from host-only `0600` `deploy/.env.prod` (now ignored in `.gitignore`).
- **Role & Container Privilege Separation:** `web` runs read-only rootfs, non-root UID `1001`, `cap_drop: [ALL]`, `no-new-privileges:true`, and connects solely via `bsl_app` (`NOSUPERUSER NOBYPASSRLS`). Schema DDL runs exclusively on-demand via `docker compose --profile ops run --rm ops npm run db:migrate` using `bsl_migrator`.
- **Health Checks & Observability:** New read-only `GET /api/health` endpoint (`src/app/api/health/route.ts`) checks PostgreSQL connectivity (`SELECT 1`), sets `Cache-Control: no-store`, leaks zero internal metadata, and powers Docker `HEALTHCHECK`, Caddy upstream health checks, and external uptime monitoring. Container logs use rotated JSON drivers (`10m × 5`).
- **Encrypted Off-Server Backups & Rollback:** `deploy/scripts/backup-postgres.sh` (PostgreSQL custom dump + uploaded bank logos + SHA-256 + GPG) paired with `deploy/scripts/offsite-sync.sh` (refuses to upload unencrypted files), `deploy/scripts/restore-verify.sh` (non-destructive restore test), and `deploy/scripts/rollback.sh` (deterministic tagged-image rollback with `/api/health` wait loop).

---

## 4. Legal & Privacy Readiness (Uzbekistan Law ZRU-547 as Amended by ZRU-1125)

### 4.1 Current Legal Framework (Updated Post-March 2026)
- **Law No. ZRU-547 ("On Personal Data", July 2, 2019)** was substantially amended by **Law No. ZRU-1125 (March 26, 2026, effective March 27, 2026)** and operationalized by **Cabinet of Ministers Resolution No. 415 (July 29, 2026, effective August 3, 2026)**.
- **End of Blanket Localization (Amended Article 27-1):** Mandatory physical storage inside Uzbekistan now applies strictly to a closed list of three categories:
  1. **Biometric personal data**
  2. **Genetic personal data**
  3. **Personal data of subscribers/users of telecommunications operators operating in Uzbekistan**
- **Permitted Cross-Border Processing & Transfers:** Personal data outside those three categories may be stored/processed abroad if at least one safeguard holds: (a) transfer to one of the **49 adequate-protection jurisdictions** approved in Resolution No. 415 (including Germany, France, Netherlands, UK, Canada, Japan, South Korea, Singapore, Switzerland, and **conditionally the USA only for EU-U.S. Data Privacy Framework–certified entities**), (b) approved Standard Contractual Clauses / Binding Corporate Rules, or (c) recognized international data-protection standards approved by the competent authority.
- **Breach Notification Deadlines (Resolution No. 415):** Data breaches involving cross-border transfers must be reported to the **Department of Migration and Personalization of the Ministry of Internal Affairs** within **24 hours** (initial notice) and **72 hours** (detailed root-cause & remediation report).
- **Database Registration (Amended Article 20):** Mandatory registration in the State Register of Databases of Personal Data is tied to databases legally required to be stored on Uzbekistan territory (biometric, genetic, telecom user data).

### 4.2 Exact Personal Data Inventory Collected by BSL

| Table | Personal Data Fields Stored | Biometric / Genetic / Telecom? | Sensitivity / Legal Notes |
| :--- | :--- | :---: | :--- |
| `users` | Full name, corporate email, optional phone, job title, `scrypt` password hash | **No** | Corporate representative & league staff accounts |
| `bank_applications` | Applicant full name, corporate email, phone, job title, review notes | **No** | Self-registration onboarding records |
| `players` | Full name, birth year (year only — no full DOB), jersey number, playing position | **No** | Corporate team roster members; **no passport, no PINFL/JSHSHIR, no photos, no home address** |
| `user_sessions` / `audit_logs` | Session hash, client IP address, user-agent, actor IDs, action trail | **No** | Security & accountability metadata (`audit_logs` append-only) |
| `banks` / `teams` / `tournaments` / `matches` | Bank corporate profile, logo, sports statistics | **No** | Organizational & sports competition records |

### 4.3 Practical Compliance Implications for BSL
1. **Primary Hosting in Tashkent Remains Best Practice:** Even though ZRU-1125 removes blanket localization for non-biometric corporate sports data, hosting BSL's primary VPS & PostgreSQL 16 in Tashkent keeps core data inside Uzbekistan, satisfies conservative bank infosec questionnaires immediately, and provides low TAS-IX latency.
2. **Compliant Transactional Email & Off-Server Backup Flexibility:** Under ZRU-1125 + Resolution No. 415, using EU-hosted transactional SMTP (**Amazon SES `eu-central-1` Frankfurt** or **Brevo France**) or EU encrypted off-server backups (**Hetzner Germany**) falls inside the approved 49-country adequate-protection list (whereas US-based providers require verifying active EU-U.S. DPF certification). Using a secondary Uzbekistan S3 bucket eliminates cross-border transfer questions entirely for backups.
3. **Mandatory Operational Privacy Controls Before Public Launch:**
   - Publish a bilingual (RU + UZ `O‘RQ-1184`) **Privacy Notice** covering operator identity, data categories, lawful basis/purpose, retention schedule, cross-border email relay disclosure, and contact email for access/rectification/deletion requests.
   - Add explicit consent acknowledgment on `/register` and in the bank-participation agreement confirming each bank has employee consent to list players' full names and birth years in public interbank tournament rosters/match timelines.
   - Define concrete retention rules (e.g., purge expired `user_sessions` / `password_reset_tokens` / `invitations` after 30–90 days; archive rejected `bank_applications` after 12 months; retain public competition history & `audit_logs` per league governance policy).
   - Establish an internal 24h / 72h security-incident escalation procedure.

### 4.4 Questions Flagged for Qualified Uzbekistan Legal Counsel *(Mandatory Review Before Launch)*
1. Confirm the exact Uzbekistan legal entity acting as Personal Data Operator (LLC / NGO / Banking Association) and verify whether BSL requires voluntary or mandatory notification/registration under amended Article 20 of ZRU-547 given commercial bank participants.
2. Review whether publishing participating bank employees' full names on public match event timelines requires individual written/electronic consent collected by each participating bank (Data Controller vs Processor allocation in the League Participation Agreement).
3. Verify exact wording of the RU/UZ Privacy Notice and consent checkbox required on `/register`, plus formal Data Processing Agreements (DPAs) with the chosen VPS, S3 backup, and transactional SMTP providers.
4. Confirm whether any participating commercial bank imposes stricter Central Bank of Uzbekistan (CBU) cybersecurity / outsourcing vendor rules beyond ZRU-547/ZRU-1125.

---

## 5. Domain & Email Configuration (`banksportsleague.uz`)

- **Availability Status:** **UNVERIFIED — do NOT assume `banksportsleague.uz` is available.** Before purchasing, verify WHOIS availability on `https://cctld.uz` and prepare fallback candidates (e.g. `bsl.uz`, `bankleague.uz`, `bankliga.uz`) if unavailable.
- **Domain Ownership:** Register strictly under the operating organization's legal entity account at an accredited `cctld.uz` registrar (never under a personal freelancer account); enable registrar 2FA and domain transfer lock.

### Required DNS Records (Replace `<VPS_IPV4>` and `<SMTP_...>` after provisioning)

| Type | Name / Host | Value / Target | Purpose |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `<VPS_IPV4>` | Primary apex site (`https://banksportsleague.uz`) |
| `A` *(or `CNAME`)* | `www` | `<VPS_IPV4>` *(or `banksportsleague.uz`)* | Redirects `308` via Caddy to apex domain |
| `CAA` *(recommended)* | `@` | `0 issue "letsencrypt.org"` | Restricts TLS certificate issuance to Let's Encrypt |
| `TXT` | `@` | `v=spf1 include:<smtp-spf-domain> ~all` | SPF authorization for outbound BSL mail |
| `CNAME` / `TXT` | `<provider-selector>._domainkey` | `<DKIM public key from SMTP provider>` | DKIM cryptographic email signing |
| `TXT` | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@banksportsleague.uz; adkim=s; aspf=s` | DMARC alignment & reporting (upgrade to `p=reject` after 2 weeks of clean reports) |
| `MX` *(if receiving ops mail)* | `@` | `<corporate mail provider MX>` | Required if receiving `dmarc@` / `ops@` / `privacy@` replies |

- **Application & Email Integration:**
  - Set `APP_URL=https://banksportsleague.uz`, `BSL_DOMAIN=banksportsleague.uz`, `MAIL_TRANSPORT=smtp`, and verified `SMTP_FROM="Bank Sports League <noreply@banksportsleague.uz>"` in `deploy/.env.prod`.
  - Verify live delivery of both **Admin Invitation** (`/admin` → `/invite/[token]`) and **Password Reset** (`/forgot-password` → `/reset-password/[token]`) into real corporate bank email gateways before opening pilot sign-ups.

---

## 6. Completed Safe Local Preparation & Rehearsal Results

### 6.1 Files Added / Updated in Commit `25371bd`
1. `next.config.ts` — gated `output: "standalone"` via `NEXT_OUTPUT_STANDALONE=true` (zero impact on `npm run demo:start`).
2. `src/app/api/health/route.ts` — read-only `GET /api/health` DB connectivity probe (`200 ok` / `503 degraded`, `Cache-Control: no-store`).
3. `Dockerfile` & `.dockerignore` — multi-stage `node:24-alpine` (`builder`, `ops`, non-root UID 1001 `runner`), excluding demo seeds and devDependencies.
4. `deploy/docker-compose.prod.yml` — full single-server stack (`postgres:16-alpine`, `web`, `caddy:2-alpine`, `profiles: ["ops"]`).
5. `deploy/caddy/Caddyfile` — automatic HTTPS, `www` → apex `308`, HSTS, `3 MB` edge body cap, trusted proxy header overwrite, `/api/health` check.
6. `deploy/.env.prod.example` — zero-secret production env template matching exact application variable names.
7. `deploy/scripts/offsite-sync.sh` & `deploy/scripts/rollback.sh` — encrypted-only off-server backup sync and deterministic image-tag rollback script (all deployment files normalized to strict Unix LF).
8. `.gitignore` — blocked `.env.prod`, `deploy/.env.prod`, `.env.staging`, `deploy/.env.staging`.

### 6.2 Safe Local Rehearsal & Test Suite Results

| Verification Check | Scope / Execution Details | Exact Result |
| :--- | :--- | :---: |
| **Compose Config Validation** | `docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env.prod.example --profile ops config --quiet` | **PASS** |
| **Standalone Next.js Build** | `NEXT_OUTPUT_STANDALONE=true npm.cmd run build` → `.next/standalone/server.js` (7,772 bytes) + `/api/health` | **PASS** |
| **Safe Standalone Production Rehearsal** | `rehearse-m14-prod.mjs` (synthetic isolated DB & uploads, zero demo seed): (1) fresh `0001`–`0005` migrations, (2) clean `bootstrap-admin`, (3) standalone `server.js` + `GET /api/health` `200`, (4) demo user rejected `401` + `SUPER_ADMIN` login `200`, (5) `BANK_MANAGER` escalation blocked `403` + persistent PNG logo upload `201`/read `200`, (6) full process+DB restart / rollback persistence check, (7) disaster-recovery restore into fresh storage with byte-for-byte parity | **PASS — 7/7 checks** |
| **TypeScript & ESLint** | `npm.cmd run typecheck` & `npm.cmd run lint` | **PASS (0 errors, 0 warnings)** |
| **Unit, Integration & RLS Suite** | `npm.cmd run test` (`vitest v5.1.1`) | **PASS — 8/8 files, 48/48 tests** (incl. 8/8 restricted-role RLS & backup/restore drills) |
| **Dependency Audit** | `npm.cmd audit --omit=dev` & `npm.cmd audit` | **PASS — 0 vulnerabilities (prod & all)** |
| **Standard Production Build** | `npm.cmd run build` (`next build --webpack`, 56 routes incl. `/api/health`) | **PASS** |
| **Playwright Chromium E2E** | `npm.cmd run test:e2e` against rebuilt production server (`127.0.0.1:3006`) | **PASS — 6/6 suites** (39.9s) |
| **Docker Desktop Live Container Run** | Checked `docker info` on Windows workstation | **NOT RUN LOCALLY** *(Docker Desktop Linux daemon was not running on host; image build & container startup must be verified on target Ubuntu 24.04 VPS before cutover)* |

---

## 7. Remaining Infrastructure & Legal Blockers

1. **No Live Uzbekistan VPS Provisioned Yet:** VPS purchase, Ubuntu 24.04 hardening, live Docker image build, and live PostgreSQL 16 `init-roles.sql` execution have not yet occurred.
2. **Domain Availability & Ownership Pending:** `banksportsleague.uz` WHOIS availability has not been verified/registered.
3. **Production SMTP Account & DNS Pending:** Live transactional email provider (Amazon SES EU / Brevo EU) account, domain verification, and SPF/DKIM/DMARC records are pending.
4. **Off-Server Backup Storage & Live Restore Drill Pending:** Secondary Uzbekistan S3 bucket (or Resolution-415 Storage Box), offline GPG keypair generation, and live `restore-verify.sh` on real PostgreSQL 16 are pending.
5. **Qualified Uzbekistan Legal Sign-Off Pending:** Formal legal review of ZRU-547 / ZRU-1125 / Resolution No. 415 obligations, bilingual Privacy Notice, consent wording, and bank participation agreement clauses is pending.

---

## 8. Exact Steps Requiring User Approval Before Proceeding to Mission 15 (Deployment)

Please explicitly approve each decision below before any paid purchase or public launch action is taken:
1. **Approve VPS Provider & Plan:** Confirm **MyCloud (`mycloud.uz`) `2 vCPU / 4 GB RAM / 60 GB SSD / 1 IPv4`** (~300,000 UZS/mo base, ~336,000 UZS/mo with 12% VAT buffer) — OR request an authenticated live quote from **ServerPlus (`serverplus.uz`)** first to compare NVMe Tier III pricing.
2. **Approve Off-Server Backup Target:** Confirm **secondary Uzbekistan S3 bucket** (~22,500 UZS/mo for 50 GB — recommended for bank infosec simplicity) OR **Hetzner Storage Box BX11** (€3.20/mo 1 TB, Germany).
3. **Approve Domain Name & Registrar:** Verify availability of `banksportsleague.uz` on `cctld.uz` and authorize registration (~27,000–32,000 UZS/yr) under the organization's legal entity.
4. **Approve Transactional SMTP Provider:** Confirm **Amazon SES `eu-central-1` (Frankfurt, ~$0.50/mo)** OR **Brevo Starter (France/EU, $9/mo)**.
5. **Authorize Legal Review:** Commission qualified Uzbekistan legal counsel to approve the RU/UZ Privacy Notice, `/register` consent text, and bank participation agreement terms under ZRU-547 / ZRU-1125 / Resolution No. 415.

---

## 9. Git Commit References & Final Recommendation

- **MVP v1.0 Code Freeze Baseline:** `c5b46d3` (`c5b46d39382061c1943eb0e4e19b7d7b5341b17a`)
- **Mission 14 Deployment Artifacts & Health Check Commit:** `25371bd` (`25371bd3f581121ee279c3ffe2bad110c72d1b10`)
- **Mission 14 Planning & Runbook Docs Commit:** Immediately follows `25371bd` on `main`.

### Final Verdict
- **CODEBASE & SAFE LOCAL RELEASE PREPARATION:** **READY**
  - MVP v1.0 is frozen, passes 100% of security, dependency (`0` vulnerabilities), RLS, standalone rehearsal (`7/7`), build, and Chromium E2E (`6/6`) gates, and ships with a complete hardened single-server Docker Compose + PostgreSQL 16 + Caddy 2 deployment blueprint.
- **LIVE PUBLIC PRODUCTION LAUNCH:** **BLOCKED (Expected — Pre-Purchase / Pre-Legal Gate)**
  - Public launch remains properly blocked until the user approves provider/domain/SMTP procurement, qualified Uzbekistan legal counsel signs off on ZRU-547/ZRU-1125 privacy readiness, and the live Ubuntu 24.04 VPS passes real public HTTPS cutover + live `restore-verify.sh` verification.
