# Bank Sports League (BSL) — Mission 7 Report
## Production Hardening & Complete MVP Workflow

**Date:** 2026-11-20  
**Repository:** `D:\AI\Bank Sports League` (branch `main`, base verified commit `8dc4576`)  
**Scope:** Resolve all 6 remaining blockers from `docs/FINAL_MVP_AUDIT.md` and verify technical readiness for a controlled pilot without rebuilding or unnecessarily redesigning working pages. `D:\AI\Backups` was not touched.

---

## 1. Skills Used and Honest Availability Record

| Skill / Tool | Status on Disk | Concrete Application in Mission 7 |
| :--- | :--- | :--- |
| **Hallmark v2.0.0** (`D:\AI\OpenCode\UniX-DesignAB\A-Hallmark\workspace\.opencode\skills\hallmark\SKILL.md`) | Available *(CLI `scripts/` absent)* | Preserved line-1 Hallmark stamp, OKLCH dark obsidian/crimson tokens, `Tektur`/`Golos Text`/`JetBrains Mono` hierarchy, no eyebrows, no `transition: all`, instant `:focus-visible`, and `overflow-x: clip` across `/invite/[token]`, `/forgot-password`, `/reset-password/[token]`, `/admin` invitations, and `ConfirmDialog`. |
| **Taste v2.5.1** (`D:\AI\OpenCode\UniX-DesignAB\B-Taste\workspace\.opencode\skills\taste-no-hooks\SKILL.md`) | Available *(CLI `scripts/` absent)* | Applied clean verb+object labels, explicit 44px+ mobile touch targets, clear confirmation dialog copy explaining historical data preservation, and live desktop/mobile screenshot verification. |
| **ECC Verification Loop** (`D:\AI\OpenCode\UniX-SkillLab\workspace\.opencode\skills\unix-verification-review\references\verification-loop.md`) | Available *(Partial ECC)* | Executed the full 6-phase loop: `tsc --noEmit`, `eslint`, `vitest --coverage`, `next build`, static secret/XSS/Hallmark scan, and live Playwright Chrome E2E + git diff review. |
| **Vercel React Best Practices & Vercel Verification** (`C:\Users\User\.gemini\config\plugins\vercel-plugin\skills\`) | Available | Eliminated impure `Date.now()` in render (computed `isExpired` server-side in `getAdminOverviewData`), preserved `React.cache()` session deduplication, and verified full browser -> API -> PostgreSQL -> UI flows. |
| **Supabase Postgres Best Practices v1.1.0** (`C:\Users\User\.codex\.tmp\plugins\plugins\build-web-apps\skills\supabase-best-practices\SKILL.md`) | Available | Authored forward-only migrations `0003` & `0004` with `SECURITY DEFINER SET search_path = ''` helper functions, `(SELECT ...)` wrapped RLS predicates, FK indexes on `password_reset_tokens`, least-privilege `bsl_app_runtime` role, and append-only `audit_logs`. |
| **shadcn/ui** (`C:\Users\User\.codex\.tmp\plugins\plugins\build-web-apps\skills\shadcn-best-practices\SKILL.md`) | Available | Built accessible `ConfirmDialog` (`role="dialog"`, `aria-modal`, Escape close, initial focus management) and inline table controls using existing semantic tokens & UI primitives. |
| **Codex Security / Claude Security** (`threat-model`, `claude-security`) | Available *(equivalent to `security-review`)* | Hardened restricted-role RLS isolation, anti-enumeration password reset, full session revocation, AWS SigV4 S3 signing, and strict UUID/path-containment upload controls. |
| **Unavailable Skills (Reported Transparently, Not Claimed):** | **Unavailable** | `UI UX Pro Max`, `vercel-web-design-guidelines`, exact slug `security-review`, `react-doctor`, active `Playwright MCP` server, `21st CLI`, and `Graphify` were not installed locally and are not claimed. |

---

## 2. Database Security Improvements (Task 1)

- **Forward-Only Migrations:**
  - `supabase/migrations/0003_runtime_rls_and_auth_tokens.sql`:
    - Created `password_reset_tokens` (hash-only `token_hash UNIQUE`, `user_id` & `expires_at` indexes).
    - Created restricted non-superuser role `bsl_app_runtime` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) with least-privilege table grants and **strictly append-only `audit_logs`** (`REVOKE ALL` + `GRANT SELECT, INSERT` only — `UPDATE`/`DELETE`/`TRUNCATE` denied by PostgreSQL itself).
    - Added `SECURITY DEFINER SET search_path = ''` helpers (`bsl_is_verified_bank`, `bsl_team_belongs_to_bank`, `bsl_is_tournament_organizer`, `bsl_is_match_organizer`, `bsl_player_has_public_match_event`).
    - Enabled and enforced RLS with explicit `USING` and `WITH CHECK` policies across all 15 tenant, tournament, auth-token, and governance tables (`banks`, `teams`, `players`, `team_rosters`, `tournaments`, `tournament_entries`, `tournament_groups`, `group_memberships`, `matches`, `match_events`, `ranking_awards`, `bank_applications`, `invitations`, `password_reset_tokens`, `audit_logs`).
    - Strictly isolated `players` and `team_rosters` for `BANK_MANAGER` to own bank (`bank_id = bsl_current_bank_id()`); froze historical tournament rosters (`tournament_id IS NOT NULL`) against bank-manager mutations.
  - `supabase/migrations/0004_reapply_withdrawn_entries_rls.sql`:
    - Refined `tournament_entries_update` so `BANK_MANAGER` can transition own unapproved entries strictly between `PENDING` and `WITHDRAWN`, while PostgreSQL RLS continues to forbid setting `APPROVED`/`REJECTED` or mutating approved/rejected entries.
- **Runtime Client & Consistent Wiring (`src/lib/db/client.ts`):**
  - `withTenantTransaction(actor, fn)` assumes `bsl_app_runtime` via `SET LOCAL ROLE` on local PGlite (or whenever `BSL_DB_RUNTIME_ROLE` is configured), and binds transaction-local `app.current_user_id`, `app.current_role`, and `app.current_bank_id` (`set_config(..., true)`).
  - `withAuthSystemTransaction(fn)` provides a tightly scoped `AUTH_SYSTEM` role context (still under `bsl_app_runtime` / `bsl_app`) for session lookup, login, invitation acceptance, and password reset.
  - `ensureDbReady()` skips DDL auto-migration when `DATABASE_URL` is configured and `BSL_AUTO_MIGRATE !== 'true'`, ensuring least-privilege production `bsl_app` connections never fail on boot attempting DDL. `scripts/migrate.ts` supports dedicated `MIGRATION_DATABASE_URL`.
  - Wired `withTenantTransaction` consistently across `src/lib/db/tournament-ops.ts`, `src/lib/db/queries.ts` (`getBankDashboardData`, `getAdminOverviewData`, `getTournamentDetail`, `getMatchDetail`), and all tenant, organizer, match, and admin API routes.
  - Fixed a real RLS defect discovered during live E2E: `POST /api/tournaments/[id]/entries` used `SELECT ... FROM tournaments ... FOR SHARE`, which in PostgreSQL triggers the table's `UPDATE` RLS policy (blocked for `BANK_MANAGER`); replaced with plain `LIMIT 1` read-only check.
  - Added PostgreSQL `42501` error mapping -> `403 Forbidden` in `src/lib/http.ts`.

---

## 3. Account Onboarding & Password Reset Implementation (Task 2)

- **Configurable Mailer (`src/lib/mail/mailer.ts`):**
  - Uses `nodemailer` when `MAIL_TRANSPORT=smtp` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — zero hardcoded credentials; fails loudly if `SMTP_HOST` is omitted).
  - Defaults to a local dev mail sink (`MAIL_TRANSPORT=sink`) writing JSON envelopes to `.data/mail-sink/` plus an in-memory test capture buffer (`getDevMailbox()` / `clearDevMailbox()`).
- **Invitation Onboarding Flow:**
  - `GET /api/auth/invite/[token]`, `POST /api/auth/accept-invite`, `POST /api/admin/invitations`, `/invite/[token]` (`src/app/invite/[token]/page.tsx` + `src/components/auth/accept-invite-form.tsx`), and the Invitation Issuer + registry UI in `/admin` (`src/components/admin/admin-console.tsx`).
  - Tokens are cryptographically random (`crypto.randomBytes`), stored strictly as SHA-256 hashes, locked via `SELECT ... FOR UPDATE` on acceptance for single-use enforcement, expire cleanly (`410`), reject replay (`409`), and issue an `HttpOnly` session cookie + `INVITATION_ACCEPTED` audit log.
- **Password Reset Flow:**
  - `POST /api/auth/forgot-password` (IP + per-email rate-limited, strict anti-enumeration always returning uniform `200 OK`, supersedes prior unused tokens, 60-min TTL, SHA-256 hash-only storage).
  - `GET /api/auth/reset-password/[token]` (token validity without leaking PII) & `POST /api/auth/reset-password` (atomic `FOR UPDATE` single-use consumption, scrypt hash update, **immediate revocation of ALL active `user_sessions`** across all devices via `revokeAllUserSessions()`, cookie clearance, `PASSWORD_RESET_COMPLETED` audit log).
  - UI routes: `/forgot-password`, `/reset-password/[token]`, and "Забыли пароль?" / "Parolni unutdingizmi?" link on `/login`.

---

## 4. Database Deployment & Compliance Architecture (Task 3)

- Added least-privilege PostgreSQL provisioning & operational tooling under `deploy/`:
  - `deploy/postgres/init-roles.sql` (`bsl_migrator`, `bsl_app_runtime`, `bsl_app` with `NOSUPERUSER NOBYPASSRLS`, and read-only `bsl_backup_reader` — zero hardcoded passwords).
  - `deploy/docker-compose.postgres.yml` (PostgreSQL 16 Alpine bound strictly to `127.0.0.1:5432`, persistent `bsl_pgdata` volume, `scram-sha-256`, `Asia/Tashkent` timezone, healthchecks, log rotation).
  - `deploy/scripts/backup-postgres.sh` (custom-format `pg_dump`, `umask 077`, SHA-256 checksum, optional GPG encryption hook, 30-day retention pruning).
  - `deploy/scripts/restore-verify.sh` (checksum verification + non-destructive restore into temporary DB + table/migration integrity check).
- Updated `.env.example` and `docs/DEPLOYMENT.md` with complete least-privilege deployment runbook and an explicit **`[BLOCKED — HUMAN INFRASTRUCTURE & LEGAL ACTION REQUIRED]`** Uzbekistan Law No. ZRU-547 compliance checklist. **No personal data was deployed outside Uzbekistan.**

---

## 5. Persistent Storage & Rate-Limiting Architecture (Tasks 4 & 5)

- **Persistent Bank Logo Storage (`src/lib/storage/logo-storage.ts`):**
  - Clean `LogoStorageAdapter` interface supporting `BSL_STORAGE_DRIVER=local` (default: atomic temp-file + rename in `BSL_UPLOAD_DIR`, strict UUID filename regex, directory containment check, suitable for persistent VPS volume `/var/lib/bsl/uploads/banks`) and `BSL_STORAGE_DRIVER=s3` (zero-dependency AWS SigV4 `AWS4-HMAC-SHA256` `PUT`/`GET`/`DELETE` for MinIO or any Uzbekistan S3-compatible object storage).
  - Refactored `POST /api/banks/[id]/logo` (inside `withTenantTransaction`, rolls back uploaded object if DB fails, deletes replaced managed logo cleanly) and `GET /api/uploads/banks/[filename]` (`nosniff`, `CSP: default-src 'none'`, immutable cache).
- **Pluggable Rate Limiting (`src/lib/security/rate-limit.ts`):**
  - Clean `RateLimitStore` interface with bounded sliding-window `MemoryRateLimitStore` (5,000-key cap, default for single-instance pilot) and optional `RedisRestRateLimitStore` (`BSL_RATE_LIMIT_BACKEND=redis` + `REDIS_REST_URL` + `REDIS_REST_TOKEN` using atomic `INCR`/`PTTL`/`PEXPIRE` pipelines with safe fallback to bounded memory). Zero paid SaaS required.

---

## 6. Bank Manager UX Completions (Task 6)

- **Edit Player (`PATCH /api/players/[id]`):** Updates `full_name`, `position`, `jersey_number`, and `birth_year` on `players` and active squad rows (`team_rosters WHERE tournament_id IS NULL`) ONLY — frozen historical tournament rosters remain immutable.
- **Safe Soft-Archive Player (`DELETE /api/players/[id]`):** Marks `players.is_active = FALSE` and active squad `team_rosters` `status = 'LEFT', left_at = NOW()`. Historical tournament rosters (`tournament_id IS NOT NULL`) and `match_events` are never deleted.
- **Withdraw Pending Application (`POST /api/tournaments/[id]/entries/[entryId]/withdraw`) + Re-Apply:** Allows `BANK_MANAGER` to withdraw own `PENDING` entry atomically (`409` on concurrent double-withdraw or already `APPROVED`/`REJECTED` entries or closed tournaments). Re-applying while `REGISTRATION_OPEN` cleanly transitions `WITHDRAWN -> PENDING`.
- **UI & Accessibility:** Added accessible `src/components/ui/confirm-dialog.tsx` (`role="dialog"`, `aria-modal="true"`, Escape close, initial focus), inline player editing & archive confirmation in `src/components/dashboard/teams-panel.tsx`, and withdraw confirmation + clear success/error feedback in `src/components/dashboard/applications-panel.tsx` (bilingual RU/UZ).

---

## 7. Security & Restricted-Role RLS Test Results

All security controls were verified under **actual restricted PostgreSQL credentials (`bsl_app_runtime`, `rolsuper = false`, `rolbypassrls = false`)** — not solely superuser connections:
- `tests/integration/rls-restricted-role.test.ts` (**8/8 PASSED**): Confirmed `current_user = 'bsl_app_runtime'`, cross-bank read & write isolation on `banks`, `teams`, `players`, `team_rosters`, `tournament_entries`, frozen historical roster protection, self-approval prevention (`WITH CHECK`), Organizer A vs B isolation, guest/tenant invisibility of `audit_logs`/`bank_applications`/`invitations`/`password_reset_tokens`, and PostgreSQL privilege enforcement (`permission denied`) blocking even `SUPER_ADMIN` from `UPDATE`/`DELETE` on `audit_logs`.
- Static scan across `src/`: `0` occurrences of secret prefixes (`sk-`, `AKIA...`), `dangerouslySetInnerHTML`, `transition-all`, or `console.log`.

---

## 8. Full Automated Test & Build Results

| Verification Command | Result | Details |
| :--- | :---: | :--- |
| `npm.cmd run typecheck` | **PASS** | `tsc --noEmit` — **0 errors** |
| `npm.cmd run lint` | **PASS** | `eslint` (`next/core-web-vitals` + `next/typescript`) — **0 errors, 0 warnings** |
| `npm.cmd run test` | **PASS** | **7/7 test files, 35/35 tests passed** (`rls-restricted-role`: 8, `full-lifecycle-and-security`: 2, `onboarding-and-reset`: 3, `bank-manager-ux`: 3, `tournament-engine`: 9, `security-and-validation`: 5, `storage-and-rate-limit`: 5) |
| `npm.cmd run test:coverage` | **PASS** | Overall `src/lib`: **70.19% stmts / 78.57% funcs** (`domain`: 93.36%, `auth/onboarding`: 97.35%, `storage/logo-storage`: 90.10%, `validation`: 100%) |
| `npm.cmd run build` | **PASS** | `next build --webpack` — **56 routes** compiled cleanly |
| `npm.cmd run test:e2e` | **PASS** | **5/5 Playwright Chrome E2E suites passed (26.4s)** against live `next start` production server covering public routes (`390`/`768`/`1280`/`1920px`), dual bank onboarding + logo upload + cross-bank `403`, full tournament lifecycle, invitation acceptance + password reset + multi-device session revocation, and Bank Manager player edit/archive + entry withdrawal + concurrent double-withdraw `[200, 409]`. |
| Visual Inspection | **PASS** | Captured & visually inspected 10 live browser screenshots (`1280px` & `390px`) of `/invite/[token]`, `/forgot-password`, `/reset-password/[token]`, `/admin` invitations, `/dashboard/teams`, and `ConfirmDialog` — 0 visual defects, 0 horizontal overflow. |

---

## 9. Remaining Human Infrastructure & Legal Actions

The following items are **external to the repository** and explicitly remain **OPEN / BLOCKED pending human execution**:

1. **Uzbekistan Law No. ZRU-547 Legal & Privacy Sign-Off:** Qualified legal review of privacy policy, user terms, and employee data consent before collecting real Uzbekistan citizen data.
2. **Uzbekistan VPS & PostgreSQL 16 Provisioning:** Rent a Tashkent / Uzbekistan VPS (within the $100–200 MVP budget), run `deploy/docker-compose.postgres.yml`, execute `deploy/postgres/init-roles.sql` with strong generated passwords, apply migrations via `MIGRATION_DATABASE_URL`, and bootstrap the first real `SUPER_ADMIN` via `npm run db:bootstrap-admin`.
3. **Domain, TLS & Reverse Proxy:** Configure DNS (`bsl.uz` or pilot domain) and Caddy/Nginx HTTPS termination with HSTS and `APP_URL=https://...`.
4. **Transactional SMTP Account:** Provision a verified SMTP relay (SPF/DKIM/DMARC configured) and set `MAIL_TRANSPORT=smtp` + `SMTP_*` environment variables.
5. **Backup & Restore Live Drill:** Schedule `deploy/scripts/backup-postgres.sh` via cron (with encrypted off-host Uzbekistan backup copy) and execute `deploy/scripts/restore-verify.sh` against the actual pilot server before onboarding the first real bank.

---

## 10. Final Readiness Verdict

| Readiness Tier | Verdict | Honest Basis |
| :--- | :---: | :--- |
| **Local Demo Ready** | **YES — VERIFIED** | Runs immediately end-to-end with embedded PostgreSQL, local logo storage, dev mail sink, 35/35 Vitest tests, and 5/5 live Chrome E2E suites passing. |
| **Controlled Pilot Ready** | **TECHNICALLY CODE-READY (INFRA & LEGAL PENDING HUMAN ACTION)** | All 6 codebase blockers from `docs/FINAL_MVP_AUDIT.md` are resolved and verified in automated + browser tests. Deploying a controlled pilot with real banks requires completing the 5 human infrastructure/legal steps in Section 9 above. |
| **Full Multi-Instance Production Ready** | **NOT YET (INFRA & SCALE PREREQUISITES PENDING)** | Code abstractions for S3-compatible object storage (`BSL_STORAGE_DRIVER=s3`) and distributed Redis rate limiting (`BSL_RATE_LIMIT_BACKEND=redis`) are implemented and unit-tested, but full multi-instance production requires provisioning those live services inside Uzbekistan, WAL/PITR PostgreSQL backups, monitoring/alerting, and formal legal/bank security approval. |
