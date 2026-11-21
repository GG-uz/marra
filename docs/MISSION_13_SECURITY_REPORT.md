# Bank Sports League (BSL) — Mission 13: Final Security, Reliability & Launch Readiness Audit Report

- **Project:** Bank Sports League (`D:\AI\Bank Sports League`)
- **Audit Type:** Final Security, Reliability, Database/Backup & Launch Readiness Audit (Pre-Deployment)
- **Base Commit Audited:** `44a3624` (`main`, post-Mission 11 & Mission 12 manual acceptance 15/15)
- **Hardening & Regression Test Commit:** `fca3b2a` (`fca3b2a1bf7c34b33295519dfc46b467bf14a2c0`)
- **Deployment Action Taken:** None (per policy — audit and code hardening only; zero deployment or external hosting changes)
- **Skills Actually Consulted & Applied:** `react-best-practices`, `verification` (full-story end-to-end verification), `hallmark`, `design-taste-frontend`, `21st-ui-review`, combined with structured OWASP ASVS / PostgreSQL RLS / Vitest / Playwright negative security verification. No unavailable skills were claimed.

---

## Executive Summary

A full-stack security, authorization, database isolation, backup/restore, reliability, and dependency audit was performed on Bank Sports League before public deployment. The codebase already had a strong core foundation from earlier missions (parameterized PostgreSQL queries, PostgreSQL Row-Level Security with a restricted runtime role, `scrypt` password hashing, `HttpOnly` sessions stored as SHA-256 hashes, Same-Origin CSRF checks, and magic-byte image validation).

Mission 13 uncovered **9 concrete security and reliability findings** (5 High, 4 Medium — including 1 upstream runtime dependency advisory and 2 dev-only advisories) plus external production infrastructure prerequisites. **All 8 application-layer and backup-script defects were fixed in code and verified via automated unit tests, PostgreSQL integration drills, live negative HTTP probes, and Chromium E2E testing.**

- **LOCAL MVP / CONTROLLED PILOT DEMO READINESS:** **GO**
- **PUBLIC PRODUCTION LAUNCH READINESS:** **CONDITIONAL GO** (application codebase is ready; public launch remains strictly gated on Uzbekistan VPS / PostgreSQL 16 provisioning, Law No. ZRU-547 legal sign-off, TLS/HSTS reverse proxy, transactional SMTP, and a live-server backup/restore drill).

---

## 1. Security Findings by Severity

| ID | Severity | Component / File | Finding Summary | Status |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | **HIGH** | `src/lib/validation/schemas.ts`, `src/app/api/admin/banks/route.ts`, `src/app/banks/[slug]/page.tsx` | **Stored XSS via `websiteUrl`:** Zod `.url()` previously permitted non-HTTP URI schemes (`javascript:alert(1)`, `data:text/html,...`) which were rendered directly into `<a href={bank.websiteUrl}>` on public bank profile pages. | **FIXED** |
| **SEC-02** | **HIGH** | `src/app/api/auth/login/route.ts`, `src/app/api/players/route.ts`, `src/app/api/auth/reset-password/route.ts` | **Suspended Bank Manager Re-Login & Roster Read Bypass + Cookie Flag Inconsistency:** When a bank was suspended, existing sessions were revoked, but a `BANK_MANAGER` could still mint a fresh session via `/api/auth/login` and read roster data via `GET /api/players`. Additionally, `/api/auth/reset-password` cleared cookies with hardcoded `secure: NODE_ENV === "production"` instead of using the centralized HTTPS-aware helper. | **FIXED** |
| **SEC-03** | **HIGH** | `src/lib/mail/mailer.ts`, `src/lib/security/csrf.ts` | **Host Header Injection Risk on Reset/Invite Links & Proxy Host Trust:** In production without `APP_URL`, `getAppBaseUrl()` fell back to `request.url` host, allowing potential poisoned invitation/password-reset links. `csrf.ts` also evaluated `x-forwarded-host` even when an explicit `APP_URL` was configured. | **FIXED** |
| **SEC-04** | **HIGH** *(Runtime)* / **CRITICAL** *(Dev-only)* | `package.json` / `package-lock.json` (`zod@3.25.76`, `vitest@3.2.7`) | **Upstream Dependency Advisories (`npm audit`):** Runtime dependency `zod@3.25.76` has `GHSA-mrhx-c7xc-m3w5` (High, CVSS 7.5: memory exhaustion on oversized constrained collections; fixed in `zod@4.6.7`). Dev-only toolchain `vitest@3.2.7` / `tinypool` / `glob` / `minimatch` reports 2 Critical and 5 Moderate advisories (not bundled or shipped in production runtime). | **MITIGATED (Runtime) / OPEN UPSTREAM** |
| **SEC-05** | **HIGH** | `src/lib/auth/onboarding.ts`, `src/app/api/admin/invitations/route.ts`, `src/lib/mail/mailer.ts` | **SMTP Outage Anti-Enumeration Leak & Phantom Invitations:** An SMTP delivery error in `requestPasswordResetTx` threw HTTP `500` only for existing user emails (leaking account existence during mail outages), left undelivered tokens active, and lacked SMTP socket timeouts. Similarly, `POST /api/admin/invitations` left phantom active invitations when SMTP failed. | **FIXED** |
| **SEC-06** | **MEDIUM** | `next.config.ts`, `src/app/api/auth/*`, `src/app/api/players/route.ts` | **Missing Content-Security-Policy (CSP), `X-DNS-Prefetch-Control`, & `Cache-Control: no-store`:** Responses lacked a `Content-Security-Policy` header and `X-DNS-Prefetch-Control: off`; sensitive auth/token/roster JSON endpoints lacked explicit `Cache-Control: no-store`. | **FIXED** |
| **SEC-07** | **MEDIUM** | `src/lib/db/client.ts`, `src/lib/http.ts` | **Permanent Startup Failure Latch & Unhandled Pool Errors:** If initial DB connection failed transiently, `ensureDbReady()` permanently cached the rejected promise until manual server restart. `pg.Pool` lacked an `'error'` event handler and connection/statement timeouts; PostgreSQL outage errors returned raw `500` instead of `503 Service Unavailable`. | **FIXED** |
| **SEC-08** | **MEDIUM** | `src/lib/auth/password.ts`, `src/lib/http.ts`, API JSON routes | **Error Object Logging Leakage, Login Timing Difference, Malformed JSON `500`, & Unbounded `scrypt` Parameters:** `handleApiError` logged raw error objects; unknown email logins skipped `scrypt` work; malformed JSON threw `500`; `verifyPassword` did not bound parsed `scrypt` cost parameters (`N`, `r`, `p`) or validate hex format. | **FIXED** |
| **SEC-09** | **MEDIUM** | `deploy/scripts/backup-postgres.sh` | **Uploaded Bank Logos Excluded from Backup Script:** `backup-postgres.sh` archived PostgreSQL custom dumps (`pg_dump -Fc`) with SHA-256 and optional GPG encryption, but did not back up local persistent bank logo uploads (`BSL_UPLOAD_DIR`). | **FIXED** |

---

## 2. Issues Fixed in Mission 13

1. **Stored XSS URL Hardening (`SEC-01`):**
   - Added `isSafeHttpUrl()` and `safeOptionalHttpUrlSchema` in `src/lib/validation/schemas.ts`, restricting `websiteUrl` strictly to `http:` and `https:` schemes with valid hostnames.
   - Applied the schema to `bankApplicationSchema`, `updateBankProfileSchema`, and `POST /api/admin/banks`.
   - Added a defense-in-depth `isSafeHttpUrl(bank.websiteUrl)` rendering guard in `src/app/banks/[slug]/page.tsx`.
2. **Suspended Bank Enforcement & Cookie Consistency (`SEC-02`):**
   - Updated `POST /api/auth/login` to join `banks.status` and deny (`403`) fresh logins by `BANK_MANAGER` accounts whose bank is not `VERIFIED`.
   - Enforced `assertBankScope(actor, actor.bankId)` on `GET /api/players` for `BANK_MANAGER` actors (blocking suspended bank reads at API level alongside PostgreSQL RLS).
   - Updated `POST /api/auth/reset-password` to use `buildClearedSessionCookieOptions(request)` for consistent `HttpOnly`, `SameSite=Lax`, and HTTPS-aware `Secure` flags.
3. **Host Header Injection & CSRF Hardening (`SEC-03`):**
   - Hardened `getAppBaseUrl()` in `src/lib/mail/mailer.ts` to normalize origins (stripping paths/userinfo) and fail closed in production if `APP_URL` is absent on non-loopback hosts.
   - Tightened `src/lib/security/csrf.ts` to require `http:`/`https:` schemes on `Origin`/`Referer`, prefer configured `APP_URL` host matching, and avoid trusting spoofable `x-forwarded-host` when `APP_URL` is configured.
4. **SMTP Timeout, Rollback & Anti-Enumeration Protection (`SEC-05`):**
   - Added explicit SMTP timeouts (`connectionTimeout: 8000`, `greetingTimeout: 8000`, `socketTimeout: 10000`) in `src/lib/mail/mailer.ts`.
   - Wrapped `sendPasswordResetEmail` in `src/lib/auth/onboarding.ts`: on failure, marks the undelivered token `used_at = NOW()`, logs only sanitized `{ code }`, and returns cleanly so `/api/auth/forgot-password` always emits a uniform `200 OK` response.
   - Wrapped `sendInvitationEmail` in `src/app/api/admin/invitations/route.ts`: on failure, expires the undelivered invitation immediately and returns `503 Service Unavailable`.
5. **Security Headers & Sensitive Cache Controls (`SEC-06`):**
   - Added `Content-Security-Policy` (`default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'` — omitting `'unsafe-eval'` in production) and `X-DNS-Prefetch-Control: off` in `next.config.ts`.
   - Added `Cache-Control: no-store` to `/api/auth/login`, `/api/auth/me`, `/api/auth/reset-password`, `/api/auth/reset-password/[token]`, `/api/auth/invite/[token]`, `/api/admin/invitations`, and `/api/players`.
6. **Database Connection Self-Recovery & Graceful Outage Handling (`SEC-07`):**
   - Updated `ensureDbReady()` in `src/lib/db/client.ts` to clear `dbState.initPromise` on error so subsequent requests automatically recover after transient DB outages.
   - Added `connectionTimeoutMillis: 5000`, `statement_timeout: 15000`, and `dbState.pgPool.on("error", ...)` with sanitized error logging.
   - Mapped PostgreSQL connectivity/shutdown error codes (`ECONNREFUSED`, `ETIMEDOUT`, `57P01/02/03`, `08001/06`) to clean HTTP `503 Service Unavailable` in `src/lib/http.ts`.
7. **Input Bounds, Constant-Time Login Work, `scrypt` Bounds & Log Sanitization (`SEC-08`):**
   - Added `readBoundedJson(request, 65_536)` in `src/lib/http.ts` (`413 Payload Too Large` above 64 KB; `400 Invalid JSON request body` on malformed JSON) and wired it across public, auth, bank, player, and admin endpoints.
   - Added `dummyVerifyPassword(password)` in `src/lib/auth/password.ts` for unknown emails during login and bounded parsed `scrypt` cost parameters (`1024 <= N <= 65536`, `r <= 16`, `p <= 4`) + strict hex validation.
   - Sanitized `handleApiError` logging to emit only `{ name, code }` (never full error objects, headers, request payloads, credentials, or PII).
8. **Upload Backup Coverage (`SEC-09`):**
   - Extended `deploy/scripts/backup-postgres.sh` (strict Unix LF) with optional `BACKUP_UPLOADS_DIR` archival (`bsl-uploads-<TIMESTAMP>.tar.gz`, SHA-256 checksum, optional GPG encryption, and retention pruning).

---

## 3. Issues Still Open

### 3.1 Application / Dependency Open Items (Tracked — Non-Blocking for Local MVP)
1. **`zod@3.25.76` (`GHSA-mrhx-c7xc-m3w5` — High, Runtime Dependency):**
   - **Why still open:** Fixed only in `zod@4.6.7`, which is a breaking major upgrade and currently conflicts with `eslint-config-next@16.4.5 -> eslint-plugin-react-hooks@7.1.1` peer compatibility with Zod v3.
   - **Active Mitigation:** All public and sensitive JSON API endpoints enforce strict `64 KB` body caps (`readBoundedJson` -> `413`), and all arrays/strings carry explicit max-length constraints, preventing oversized collection memory exhaustion at the HTTP boundary.
   - **Remediation Plan:** Schedule a dedicated post-pilot PR to upgrade `zod` to `^4.6.7` once `eslint-config-next` aligns (or decouple ESLint peer resolution) and re-run full schema & E2E verification.
2. **`vitest@3.2.7` / `tinypool` / `glob` / `minimatch` (2 Critical, 5 Moderate — Dev-Only Toolchain):**
   - **Why still open:** Fixed in `vitest@5.x` (major toolchain upgrade). Confirmed **zero presence** in production dependencies (`npm audit --omit=dev` shows `0` critical, `0` moderate, `1` high (`zod`)).
   - **Remediation Plan:** Upgrade `vitest` and `@vitest/coverage-v8` in a dedicated maintenance PR.
3. **CSP `script-src 'unsafe-inline'`:**
   - **Why still open:** Next.js App Router inline hydration bootstrap scripts require either `'unsafe-inline'` or per-request CSP nonces via `middleware.ts` / `proxy.ts`. Production CSP already removes `'unsafe-eval'`, blocks `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, and `form-action 'self'`, and zero `dangerouslySetInnerHTML` calls exist in `src/`.
   - **Remediation Plan:** Optionally adopt nonce-based CSP in `proxy.ts` during production reverse-proxy hardening.

### 3.2 External Infrastructure & Governance Open Items (Mandatory Before Public Launch)
- Provisioning Uzbekistan-hosted VPS + PostgreSQL 16 + legal compliance attestation under **Uzbekistan Law No. ZRU-547 ("On Personal Data")**.
- Configuring TLS 1.2/1.3 reverse proxy (Caddy/Nginx) with `Strict-Transport-Security` (HSTS), trusted `X-Forwarded-Proto: https`, and explicit `APP_URL=https://<domain>`.
- Configuring authenticated transactional SMTP provider with SPF/DKIM/DMARC.
- Executing `deploy/scripts/backup-postgres.sh` and `deploy/scripts/restore-verify.sh` on the live PostgreSQL 16 host with off-host encrypted storage located in Uzbekistan.
- Enabling distributed rate limiting (`BSL_RATE_LIMIT_BACKEND=redis` or Nginx/Caddy edge rate limits) if scaling beyond a single Node.js instance.

---

## 4. Database and Backup Assessment

### Verified Facts
- **Schema & Migrations (`0001`–`0005`):** All SQL queries use parameterized placeholders (`$1`, `$2`, ...); zero string-interpolated SQL statements exist.
- **Real Migration Upgrade Drill (Verified in `tests/integration/security-audit-and-recovery.test.ts`):** Created a database migrated only through `0001`–`0004` containing pre-existing users, banks, players, tournaments, and entries, then executed `runMigrations()` to upgrade live to `0005_mission11_integrity_and_rls.sql`. Verified:
  - `schema_migrations` recorded `0001` through `0005` with zero data loss.
  - `bank_applications_pending_email_uniq` partial unique index blocked duplicate pending applications (`23505`).
  - Restricted non-superuser role `bsl_app_runtime` (`NOSUPERUSER NOBYPASSRLS`) could withdraw its own pending entry and clean up `team_rosters` rows under the new `0005` RLS policy while remaining blocked from cross-bank access.
- **Tenant Isolation at PostgreSQL Layer:** Verified across `tests/integration/rls-restricted-role.test.ts` (8 tests) and `tests/integration/full-lifecycle-and-security.test.ts` (2 tests) that `bsl_app_runtime` enforces `FORCE ROW LEVEL SECURITY` on `teams`, `players`, `team_rosters`, `tournament_entries`, `user_sessions`, `password_reset_tokens`, and `user_invitations`.
- **Disposable Backup & Restore Verification Drill (Verified in `tests/integration/security-audit-and-recovery.test.ts`):**
  - Exported an isolated database via `PGlite.dumpDataDir("gzip")`, calculated its SHA-256 checksum, verified checksum match, backed up a real uploaded PNG bank logo from `LocalPersistentLogoStorage` into a backup directory, restored both into a brand-new `PGlite` instance + fresh upload directory, and verified **exact row-for-row table counts** (banks, users, players, tournaments) and **byte-for-byte PNG logo parity**.
- **Production Backup Script Review:** `deploy/scripts/backup-postgres.sh` (strict Unix LF) creates `pg_dump -Fc` custom dumps, writes SHA-256 checksums, optionally archives `BACKUP_UPLOADS_DIR`, optionally encrypts both with GPG, and prunes old archives by `RETENTION_DAYS`. `deploy/scripts/restore-verify.sh` performs non-destructive restore checks into a temporary database (`DROP DATABASE` on exit) and validates core tables.

### Remaining Assumption / Gap
- Because no production PostgreSQL 16 VPS is deployed yet, `backup-postgres.sh` and `restore-verify.sh` have been verified via static script audit + automated PGlite/storage equivalent drill, **not yet executed against the actual production Linux PostgreSQL 16 host**. Running a live `restore-verify.sh` drill on the target Uzbekistan server is a mandatory pre-launch gate.

---

## 5. Reliability Assessment

- **Transient DB Outage Self-Recovery:** `ensureDbReady()` resets `initPromise` on failure; `pg.Pool` catches idle pool errors and bounds connection (`5s`) and statement (`15s`) timeouts; outage codes return clean `503 Service Unavailable`.
- **Atomic Concurrency Safety (Verified via Integration Tests):**
  - Concurrent `acceptInvitationTx` calls (`Promise.allSettled`) on the same token: **exactly 1 succeeds**, 1 rejects atomically with `400/409`, creating exactly 1 user account.
  - Concurrent `completeTournamentTx` calls (`Promise.allSettled`) on the same tournament: **exactly 1 succeeds**, 1 rejects cleanly, creating **0 duplicate ranking awards**.
- **Session Expiration & Revocation:** Expired sessions (`expires_at < NOW()`) are rejected at lookup; bank suspension revokes active sessions in the same transaction and blocks re-login (`403`).
- **SMTP Outage Tolerance:** Simulated SMTP outage against closed port `127.0.0.1:1` during `requestPasswordResetTx`: completed cleanly with rolled-back token (`used_at IS NOT NULL`), sanitized `{ code: 'ESOCKET' }` log, and uniform response (no `500`, no hang).
- **Modest Local Performance Assessment** (Built `next start` production server + isolated seeded PGlite DB, 2 warm-ups + 10 sequential requests per route on `127.0.0.1:3006`):

| Route | Type | HTTP Status | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `/` | SSR Page | `200` | 28.8 | 46.6 | 50.9 | 50.9 |
| `/tournaments` | SSR Page | `200` | 19.2 | 31.9 | 34.9 | 34.9 |
| `/rankings` | SSR Page | `200` | 23.5 | 30.4 | 37.4 | 37.4 |
| `/banks` | SSR Page | `200` | 15.0 | 28.0 | 30.8 | 30.8 |
| `/api/rankings` | JSON API | `200` | 4.4 | 14.7 | 16.9 | 16.9 |
| `/api/tournaments` | JSON API | `200` | 7.3 | 15.3 | 18.7 | 18.7 |

*Note: Local timings reflect single-user PGlite latency on a local dev machine and establish a clean baseline without N+1 or render bottlenecks; production latency must still be re-measured under PostgreSQL 16 + reverse proxy.*

---

## 6. Tests and Exact Results

All verification gates were executed after the final Mission 13 code edits:

| Verification Gate | Command / Scope | Exact Result |
| :--- | :--- | :--- |
| **TypeScript Check** | `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| **ESLint Check** | `npm.cmd run lint` (`eslint`) | **PASS** (0 errors, 0 warnings) |
| **Unit & Integration Suite** | `npm.cmd run test` (`vitest run`) | **PASS — 8/8 test files, 45/45 tests passed** (25.15s) |
| — `security-and-validation.test.ts` | XSS URLs, Host injection, 413/400 JSON, scrypt bounds, 503 DB outage, CSRF, uploads, Uzbek `O‘RQ-1184` | **12/12 passed** |
| — `security-audit-and-recovery.test.ts` *(New)* | `0001-0004 -> 0005` upgrade drill, atomic concurrency, expired session, SMTP outage resilience, disposable backup/restore + logo checksum drill | **3/3 passed** |
| — `rls-restricted-role.test.ts` | Non-superuser `bsl_app_runtime` PostgreSQL RLS enforcement across all tenant tables | **8/8 passed** |
| — `full-lifecycle-and-security.test.ts` | Two-bank isolation + full tournament lifecycle | **2/2 passed** |
| — `onboarding-and-reset.test.ts` | Invitation, reset, replay rejection, session invalidation | **3/3 passed** |
| — `bank-manager-ux.test.ts` | Roster edits, archive, withdraw & re-apply | **3/3 passed** |
| — `tournament-engine.test.ts` | Standings, tiebreakers, bracket progression | **9/9 passed** |
| — `storage-and-rate-limit.test.ts` | Logo storage abstraction + rate limiter | **5/5 passed** |
| **Static Security & Hallmark Scan** | Regex scan across `src/**/*.ts(x)` for `dangerouslySetInnerHTML`, `innerHTML`, `eval(`, `new Function`, secrets (`sk-`, `AKIA`), `transition-all`, `console.log(` | **PASS — CLEAN (0 matches)** |
| **Production Build** | `npm.cmd run build` (`next build --webpack`) | **PASS** (Compiled in 12.5s, 20/20 static pages, 55 app/API routes verified) |
| **Live Negative HTTP Security Probes** | `verify-m13-security-perf.mjs` vs built `next start` (`127.0.0.1:3006`) | **PASS — 12/12 assertions passed** (CSP/headers, CSRF 403, 70 KB payload 413, bad JSON 400, SQLi 400, XSS URL 400, unauth 401, enumeration resistance, HttpOnly/SameSite/no-store cookies, RBAC/cross-tenant 403, disguised SVG upload 400, suspended bank revocation & re-login 403) |
| **Full Browser E2E Suite** | `npm.cmd run test:e2e` (`playwright test` vs built `next start` on `127.0.0.1:3006`) | **PASS — 6/6 suites passed** (39.0s; 0 CSP violations, 0 console errors, 0 page errors, 0 overflow across 390/768/1280/1920px) |
| **Dependency Audit** | `npm.cmd audit --omit=dev --json` & `npm.cmd audit --json` | **Production deps:** 1 High (`zod@3.25.76`, mitigated), 0 Critical. **All deps (incl. dev):** 2 Critical + 5 Moderate (`vitest@3.2.7` toolchain, dev-only) + 1 High (`zod`). |

---

## 7. List of Modified & Created Files

### Modified Files (23)
1. `deploy/scripts/backup-postgres.sh`
2. `next.config.ts`
3. `src/app/api/admin/banks/route.ts`
4. `src/app/api/admin/invitations/route.ts`
5. `src/app/api/auth/accept-invite/route.ts`
6. `src/app/api/auth/forgot-password/route.ts`
7. `src/app/api/auth/invite/[token]/route.ts`
8. `src/app/api/auth/login/route.ts`
9. `src/app/api/auth/me/route.ts`
10. `src/app/api/auth/reset-password/[token]/route.ts`
11. `src/app/api/auth/reset-password/route.ts`
12. `src/app/api/bank-applications/route.ts`
13. `src/app/api/banks/[id]/route.ts`
14. `src/app/api/players/route.ts`
15. `src/app/banks/[slug]/page.tsx`
16. `src/lib/auth/onboarding.ts`
17. `src/lib/auth/password.ts`
18. `src/lib/db/client.ts`
19. `src/lib/http.ts`
20. `src/lib/mail/mailer.ts`
21. `src/lib/security/csrf.ts`
22. `src/lib/validation/schemas.ts`
23. `tests/unit/security-and-validation.test.ts`

### Newly Created Files (3)
1. `tests/integration/security-audit-and-recovery.test.ts`
2. `docs/MISSION_13_SECURITY_REPORT.md` *(this report)*
3. `docs/LAUNCH_READINESS_CHECKLIST.md`

---

## 8. Git Commit References

- **Base Commit (Pre-Audit):** `44a3624` — `feat(mission-11): complete MVP functional audit, tournament/admin/bank fixes, deterministic RU/UZ formatting, and full O'RQ-1184 localization`
- **Mission 13 Hardening & Tests Commit:** `fca3b2a` (`fca3b2a1bf7c34b33295519dfc46b467bf14a2c0`) — `security(mission-13): harden auth, XSS URLs, Host/CSRF, DB/SMTP resilience, and backup archival`
- **Mission 13 Audit Docs Commit:** Immediately follows `fca3b2a` on `main` containing `docs/MISSION_13_SECURITY_REPORT.md` and `docs/LAUNCH_READINESS_CHECKLIST.md`.

---

## 9. Remaining Infrastructure Dependencies (Non-Code)

The following external dependencies live outside the Git repository and must be completed before opening public traffic:
1. **Uzbekistan Hosting & Legal Compliance (Law No. ZRU-547):** Production application server, PostgreSQL 16 database, persistent uploads volume, and encrypted backup destination must physically reside within the Republic of Uzbekistan, accompanied by formal privacy notice / legal review for corporate participant personal data.
2. **PostgreSQL 16 Role Separation:** Execute `deploy/postgres/init-roles.sql` with strong random passwords so migrations run under `bsl_migrator` while the Next.js runtime connects strictly as `bsl_app_runtime` (`NOSUPERUSER NOBYPASSRLS`).
3. **TLS Termination & Reverse Proxy:** Terminate HTTPS (TLS 1.2/1.3) via Caddy or Nginx with `Strict-Transport-Security: max-age=31536000; includeSubDomains`, forward `X-Forwarded-Proto: https`, strip untrusted `X-Forwarded-For` / `X-Forwarded-Host` from external clients, and set `APP_URL=https://<production-domain>`.
4. **Transactional Email Infrastructure:** Configure production SMTP credentials (`BSL_MAIL_DRIVER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) with valid SPF, DKIM, and DMARC DNS records.
5. **Automated Backups & Verified Live Restore:** Schedule daily `deploy/scripts/backup-postgres.sh` (with `BACKUP_UPLOADS_DIR` and `BACKUP_GPG_RECIPIENT`) via cron/systemd timer, replicate encrypted archives to a second Uzbekistan storage location, and pass a live `deploy/scripts/restore-verify.sh` run on the production host.
6. **Observability & Multi-Instance Rate Limiting:** Configure process supervision (systemd/Docker), `/api/rankings` uptime health check, disk/memory alerts, and distributed Redis or reverse-proxy rate limiting if running more than 1 Node.js replica.

---

## 10. Final Recommendation

> **Important Distinction:** Passing automated unit, integration, and browser E2E tests is necessary but **never sufficient on its own** for a public production launch. Production readiness requires both verified application security AND verified external infrastructure, legal localization, TLS, mail delivery, and live backup recovery.

### Verdict
1. **LOCAL MVP & CONTROLLED BANK / INVESTOR DEMO:** **GO**
   - All security, authorization, PostgreSQL RLS, concurrency, UX, localization (`RU` + `UZ` Law `O‘RQ-1184`), and regression gates pass cleanly with zero known application blockers.
2. **PUBLIC PRODUCTION LAUNCH:** **CONDITIONAL GO**
   - **Codebase Status:** Ready for deployment without further feature or architectural rewrites.
   - **Mandatory Pre-Launch Conditions:** Complete all critical items in `docs/LAUNCH_READINESS_CHECKLIST.md` (Uzbekistan Law No. ZRU-547 hosting & legal sign-off, PostgreSQL 16 least-privilege role setup, HTTPS/HSTS reverse proxy with explicit `APP_URL`, authenticated SMTP, and a passing live-host backup & restore drill). Schedule post-pilot upgrades for `zod` v4 and `vitest` v5.
