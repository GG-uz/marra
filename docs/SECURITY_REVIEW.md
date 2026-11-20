# Bank Sports League (BSL) — Security Threat Model & Review

> Authored following installed `codex-security/threat-model`, `claude-security`, `supabase-postgres-best-practices` (RLS), and ECC Phase 5 security guidelines.

## 1. Repository-Scoped Threat Model

### Primary Assets & Privileges
1. **Administrative Authority (`SUPER_ADMIN`)** — Bank verification approvals, user role elevation, organizer assignment, audit log integrity, official ranking publication.
2. **Tournament Integrity (`ORGANIZER`)** — Official tournament entries, schedules, match statuses (`LIVE`, `FINISHED`), official scores, knockout progression, and season bank ranking awards.
3. **Bank Tenant Data (`BANK_MANAGER`)** — Bank profile, teams, player rosters, and tournament entry submissions strictly scoped to `user.bank_id`.
4. **Authentication Credentials & Sessions** — Salted `scrypt` password hashes, HTTP-only revocable session tokens in `user_sessions`, invitation tokens in `invitations`.

### Trust Boundaries
1. **Unauthenticated Public Edge (`GUEST` -> App Router & Public APIs):** Read-only public data (`VERIFIED` banks, published tournaments, schedules, confirmed results, standings, rankings) + rate-limited `/api/auth/login`, `/api/bank-applications` (bank verification onboarding), and `/api/auth/register-invite`.
2. **Authenticated Session Boundary (Browser Cookie -> Next.js Route Handlers / Server Components):** Signed/random 256-bit session token hashed with SHA-256 in `user_sessions`, `HttpOnly`, `SameSite=Lax`, `Secure` (production), validated on every server request.
3. **Role & Bank-Tenant Authorization Boundary:** Server-side RBAC check + bank ownership assertion (`resource.bank_id === actor.bank_id`) enforced in application handlers AND mirrored in PostgreSQL Row-Level Security policies (`supabase/migrations/0002_rls_policies.sql`).
4. **Database & File Upload Boundary:** Strict parameterized SQL (`$1, $2` — zero string interpolation), Zod schema validation on all inputs, strict MIME/magic-byte & size validation for bank logos, safe non-executable storage.

---

## 2. Threat Scenarios & Mitigations

| # | Threat | Attack Vector | Mitigation Implemented | Verification Test |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Bank Impersonation** | Unverified actor registers claiming to represent a real Uzbekistan bank or uploads unauthorized bank logos. | Public registration submits a `bank_applications` request only (`PENDING`); zero `BANK_MANAGER` privileges granted until `SUPER_ADMIN` manually verifies authority and approves. Logo URLs/uploads restricted to verified bank managers or super admins with safe file validation. | Integration test: pending applicant cannot create teams or edit bank records (`403`). |
| 2 | **Unauthorized Role Assignment / Privilege Escalation** | User sends `role: "SUPER_ADMIN"` in registration/profile payload or calls `/api/admin/*`. | Role fields ignored on public registration; `requireRole(["SUPER_ADMIN"])` enforced server-side on all admin routes; role changes require `SUPER_ADMIN` and emit immutable `audit_logs` entry. | Integration test: `BANK_MANAGER` & `ORGANIZER` receive `403` on `/api/admin/*` and cannot escalate roles. |
| 3 | **Cross-Bank Data Access / Tenant Isolation Bypass** | Bank A manager guesses UUID of Bank B's team, player, roster, or tournament application and attempts `PATCH`/`DELETE`/`POST`. | Server checks `team.bank_id === session.user.bankId` on every bank-scoped mutation; PostgreSQL RLS policies enforce `bank_id = current_user_bank_id()` at DB level. | Integration test: Bank A manager attempting to add player or edit/apply Bank B's team receives `403`. |
| 4 | **Result Manipulation & Standings Tampering** | Bank manager or guest attempts to submit/modify match scores, mark match `LIVE`, or tamper with standings directly. | Standings are server-computed inside a DB transaction from confirmed `matches` only; match confirmation requires `ORGANIZER` assigned to that tournament (or `SUPER_ADMIN`); every score update records `before_json` & `after_json` in `audit_logs`. | Integration test: `BANK_MANAGER` & unassigned `ORGANIZER` receive `403` on match confirmation. |
| 5 | **Duplicate Registration & Double Ranking Awards** | Bank submits two teams to the same pilot tournament or double-clicks tournament completion to gain 200 ranking points. | PostgreSQL partial unique index `tournament_entries_one_active_bank_idx` on `(tournament_id, bank_id) WHERE status IN ('PENDING','APPROVED')`; `ranking_awards` has `UNIQUE (tournament_id, bank_id)` inside serializable completion transaction. | Integration test: duplicate bank entry returns `409 Conflict`; repeated completion is idempotent/rejected. |
| 6 | **Unauthorized Tournament Changes** | Organizer A attempts to edit or approve entries for Organizer B's tournament. | `assertTournamentManager(actor, tournament)` verifies `actor.role === 'SUPER_ADMIN' || tournament.organizer_id === actor.id`. | Integration test: Organizer B receives `403` on Organizer A's tournament. |
| 7 | **Brute-Force & Spam Abuse** | Automated credential stuffing on `/api/auth/login` or spam on `/api/bank-applications`. | Sliding-window rate limiter on auth & public mutation endpoints + constant-time `scrypt` verification (`crypto.timingSafeEqual`). | Unit/integration test for rate limiter threshold (`429`). |
| 8 | **CSRF & Session Hijacking** | Cross-site state-changing request from malicious origin. | `SameSite=Lax`, `HttpOnly` session cookies + explicit `Origin`/`Host` header verification on mutating API routes (`POST`/`PATCH`/`PUT`/`DELETE`). | Security audit & unit check on origin guard. |
| 9 | **Unsafe File Uploads** | SVG with embedded `<script>` or executable payload uploaded as bank logo. | Logo upload route strictly allows PNG/JPEG/WebP only (NO SVG), verifies magic bytes, enforces <= 1 MB limit, strips original filename to UUID, serves with `X-Content-Type-Options: nosniff`. | Unit test on upload validator. |

---

## 3. Uzbekistan Data Protection & Compliance Note
- **Personal Data Minimization:** MVP stores only corporate sports operational fields (representative name, work email/phone, player name, jersey number, playing position). No passport data, PINFL, financial account numbers, or medical records are collected.
- **Data Localization Warning:** Before onboarding real Uzbekistan bank employees in production, verify compliance with the Law of the Republic of Uzbekistan *On Personal Data* (No. ZRU-547, including Article 27-1 localization requirements). Because BSL uses standard PostgreSQL migrations and standard Node.js/Next.js runtime with zero vendor lock-in, the database and application can be hosted directly on Uzbekistan-located PostgreSQL infrastructure (or an approved local data center) simply by configuring `DATABASE_URL`.
- **Clean Production Guarantee:** Zero real personal data is used during development; demo fixtures exist solely in `scripts/seed-dev.ts`.

---

## 4. Phase 6 & Independent Audit Security Findings

Executed static, SQL RLS, and dynamic E2E security verification on `2026-11-20`:

1. **Secret & Leak Grep (`sk-`, `api_key`, `console.log`, `dangerouslySetInnerHTML`, `innerHTML` across `src/`):** `PASS` — 0 occurrences found.
2. **Parameterized SQL Enforcement:** `PASS` — 100% of PostgreSQL queries use `$1, $2` parameter placeholders; zero string interpolation of user input.
3. **Authentication & Session Integrity:** `PASS` — `scrypt` salted password hashing (`crypto.timingSafeEqual`), 256-bit SHA-256 hashed DB sessions, `HttpOnly`, `SameSite=Lax`, `Secure` (production), immediate session revocation on logout, user deactivation, role modification, and bank suspension.
4. **CSRF & Rate Limiting (Hardened in Independent Audit):** `PASS` — `verifySameOrigin` blocks `Sec-Fetch-Site: cross-site`, `Origin: null`, cross-origin `Origin`, and cross-origin `Referer` fallback; rate limiter enforces bounded memory (max 5,000 buckets with stale eviction) and dual IP + per-email login throttling + logo upload throttling.
5. **Upload Hardening (Hardened in Independent Audit):** `PASS` — PNG/JPEG/WebP magic bytes verified; `<svg onload=...>` rejected with `400` in both unit and live browser E2E tests; uploaded logos stored outside `public/` and served via hardened `/api/uploads/banks/[filename]` with strict UUID regex, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'`.
6. **RBAC, Cross-Tournament Integrity & Bank Tenant Isolation:** `PASS` — verified in Vitest integration (`bsl_rls_tester` non-superuser RLS isolation, unassigned Organizer B `403`, duplicate bank entry `23505`, downstream knockout amendment lock `409`, post-completion lock `409`) AND live Playwright E2E (Bank Y blocked with `403` on Bank X's bank profile, team players, and admin endpoints; cross-tournament `groupId`/`nextMatchId`/`loserNextMatchId` injection blocked).
7. **HTTP Security Headers (`next.config.ts`):** `PASS` — `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` applied globally.

### Mission 7 Security Hardening (Resolved Blockers)
1. **Database-Layer Restricted-Role RLS (`0003_runtime_rls_and_auth_tokens.sql`, `0004_reapply_withdrawn_entries_rls.sql`):**
   - Provisioned `bsl_app_runtime` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) and production role provisioning script `deploy/postgres/init-roles.sql` (`bsl_migrator`, `bsl_app_runtime`, `bsl_app`, `bsl_backup_reader`).
   - Wired `withTenantTransaction(actor, fn)` (dropping into `bsl_app_runtime` on local PGlite or when `BSL_DB_RUNTIME_ROLE` is configured, and using direct `bsl_app` login in production) across all bank, organizer, match, tournament, and admin queries/mutations, plus `withAuthSystemTransaction(fn)` for controlled auth flows.
   - Enforced strictly append-only `audit_logs` (`REVOKE ALL` + `GRANT SELECT, INSERT` only — even `SUPER_ADMIN` under `bsl_app_runtime` receives PostgreSQL `permission denied` on `UPDATE`/`DELETE`).
   - Verified under real restricted role in `tests/integration/rls-restricted-role.test.ts` (8/8 tests passing).
2. **Account Onboarding, Password Reset & Anti-Enumeration (`src/lib/auth/onboarding.ts`, `src/lib/mail/mailer.ts`):**
   - Cryptographically random tokens (`crypto.randomBytes`), SHA-256 hash-only DB storage (`invitations`, `password_reset_tokens`), atomic `FOR UPDATE` single-use consumption, expiration checks (`410`), replay rejection (`409`), uniform `200 OK` anti-enumeration on `/api/auth/forgot-password`, and immediate revocation of ALL `user_sessions` across all devices upon password reset (`revokeAllUserSessions`).
   - Configurable SMTP (`nodemailer`, zero hardcoded credentials) + local dev mail sink.
3. **Persistent Storage & Pluggable Rate Limiting:**
   - `LogoStorageAdapter` (`local` atomic temp-file + rename with strict UUID & path containment; `s3` AWS SigV4) with automatic cleanup of replaced bank logos and rollback on DB failure.
   - `RateLimitStore` (`memory` bounded sliding-window default; optional `redis` REST distributed store with safe fallback).

### Remaining Human Infrastructure & Legal Prerequisites
- **Uzbekistan Law No. ZRU-547 Data Localization & Legal Approval:** Provision Uzbekistan-located PostgreSQL/VPS hosting and complete legal/privacy sign-off before onboarding real bank employee personal data (see `docs/DEPLOYMENT.md` Section 7).
- **Production Infrastructure Secrets & Drills:** Configure real TLS domain, SMTP provider credentials, off-host encrypted backup storage, and run `deploy/scripts/backup-postgres.sh` + `deploy/scripts/restore-verify.sh` on the actual pilot server.
