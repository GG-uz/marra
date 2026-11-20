# Bank Sports League (BSL) — Verification & Test Results

> Updated after **Mission 8 — Investor & Bank-Ready Demo** on `2026-11-20`. See [`docs/MISSION_8_REPORT.md`](./MISSION_8_REPORT.md) and [`docs/MISSION_7_REPORT.md`](./MISSION_7_REPORT.md) for detailed audit, demo verification, and readiness separation.

## Summary Verification Report

```text
VERIFICATION REPORT (MISSION 8)
===============================

Build:      PASS  (next build --webpack, 56 App Router pages + API route handlers, 0 errors)
Types:      PASS  (tsc --noEmit, 0 errors)
Lint:       PASS  (eslint with next/core-web-vitals + next/typescript, 0 errors, 0 warnings)
Unit+Int:   PASS  (35/35 passed across 7 Vitest suites, including 8/8 restricted-role RLS tests)
E2E Reg.:   PASS  (5/5 Playwright Chrome regression suites passed in 27.2s against live production build)
Demo Flow:  PASS  (All 8 presentation stops + live Organizer approval + RU/UZ switch verified against isolated `npm run demo:start` with 0 console/page/HTTP errors)
Security:   PASS  (0 secret/XSS/transition-all/console.log leaks; demo seeder refuses NODE_ENV=production and external DATABASE_URL; restricted-role RLS & append-only audit_logs intact)
Responsive: PASS  (Desktop 1280px/1920px & Mobile 390px/768px verified with 0 horizontal overflows + 10 live demo screenshots inspected; 2 visual issues caught & fixed)

Local Executive Demo:  READY (isolated `.data/bsl-demo-pg`, instant reset via `npm run demo:reset`)
Controlled Pilot:      CODE-READY (pending Uzbekistan VPS, PostgreSQL 16 provisioning, TLS, SMTP creds, backup drill & ZRU-547 legal sign-off)
Production:            NOT READY (pending external Uzbekistan infrastructure, HA/PITR, S3/Redis config & legal approval)
```

---

## 1. Automated Test Breakdown

### A. Unit Tests (`19/19 PASSED`)
1. `tests/unit/tournament-engine.test.ts` (**9 tests**): Football standings (`W=3, D=1, L=0`), tie detection & explicit manual resolution, knockout penalty shootouts, match status state machine, bank ranking pilot policy (`100/70/50/30/10`), single counted team per bank.
2. `tests/unit/security-and-validation.test.ts` (**5 tests**): `scrypt` password hashing, PNG/JPEG/WebP magic-byte check & SVG XSS rejection, bounded sliding-window rate limiter, hardened CSRF (`Origin`, `Origin: null`, `Sec-Fetch-Site: cross-site`, `Referer`), `Asia/Tashkent` formatting, Cyrillic slugification, and 100% of Zod schemas.
3. `tests/unit/storage-and-rate-limit.test.ts` (**5 tests**): `LocalPersistentLogoStorage` atomic write/read/delete & path traversal rejection, managed logo filename extraction, `S3CompatibleLogoStorage` env validation & AWS SigV4 (`AWS4-HMAC-SHA256`) signing for `PUT`/`GET`/`DELETE`, `MemoryRateLimitStore` default & `RedisRestRateLimitStore` pipeline + safe memory fallback.

### B. PostgreSQL Integration & Restricted-Role RLS Tests (`16/16 PASSED`)
1. `tests/integration/rls-restricted-role.test.ts` (**8 tests**): Executed strictly under `bsl_app_runtime` (`rolsuper = false`, `rolbypassrls = false`):
   - Confirms `current_user = 'bsl_app_runtime'`, `NOSUPERUSER`, `NOBYPASSRLS`.
   - Proves Bank A cannot read Bank B's private `players`, `team_rosters`, `PENDING` `tournament_entries`, or suspended banks.
   - Proves Bank A cannot mutate Bank B's bank profile, teams, players, or frozen historical tournament rosters (`tournament_id IS NOT NULL`).
   - Proves Bank A cannot self-approve its own tournament entry (`status = 'APPROVED'` rejected by PostgreSQL RLS `WITH CHECK`), while `PENDING -> WITHDRAWN` succeeds.
   - Proves Organizer A cannot read or mutate Organizer B's tournaments or pending entries.
   - Proves tenants and guests cannot read `audit_logs`, `bank_applications`, `invitations`, or `password_reset_tokens`.
   - Proves `audit_logs` is strictly append-only at the PostgreSQL privilege layer: even `SUPER_ADMIN` under `bsl_app_runtime` receives `permission denied` on `UPDATE`/`DELETE`.
   - Proves `AUTH_SYSTEM` has controlled access to auth tokens and suspended bank status while staying restricted.
2. `tests/integration/full-lifecycle-and-security.test.ts` (**2 tests**): Clean migration (`0` fictional records), bank onboarding, tenant isolation, group ties/tiebreak, group score amendment, knockout progression & downstream lock (`409`), penalty shootout final, tournament completion, single-award rankings (`409` on repeat), and post-completion immutability.
3. `tests/integration/onboarding-and-reset.test.ts` (**3 tests**): Valid/expired/used/invalid invitation tokens, SHA-256 hash-only DB storage, single-use acceptance + session creation, anti-enumeration on unknown email, token superseding on repeat reset request, full multi-device session invalidation on password reset, reset token replay (`409`) & expiry (`410`) rejection, and SMTP missing-host config error check.
4. `tests/integration/bank-manager-ux.test.ts` (**3 tests**): Inline player edit updates `players` + active squad row while preserving frozen historical `team_rosters`; soft-archive sets `players.is_active = FALSE` and active squad `LEFT` while preserving historical `team_rosters` and `match_events`; cross-bank edit/archive blocked (`0 rows`); pending application withdraw -> re-submit -> organizer approve -> post-approval withdraw blocked (`0 rows`).

### C. Playwright Browser E2E Suite (`5/5 PASSED` in 26.4s)
Executed in real headless Google Chrome against the built Next.js production server (`next start`):
1. Public routes (`390px`, `768px`, `1280px`, `1920px`), RU/UZ switching, `1280×800` hero fold, `1920px` container cap (`<= 1360px`), 0 console/page errors.
2. Admin direct bank creation + `/register` application & pending login block + admin approval + PNG logo upload (`200 OK`, `nosniff`) + SVG XSS rejection (`400`) + cross-bank `403` isolation.
3. Complete tournament lifecycle from bank provisioning to standings, tiebreak, amendment, `LIVE`, penalties, champion, rankings awarded once, and post-completion lock (`409`).
4. Complete account onboarding: invalid invite alert -> admin issues organizer invitation -> `/invite/[token]` activates account -> second-device session verified -> invite replay blocked -> `/forgot-password` anti-enumeration & real reset request -> reads link from dev mail sink -> `/reset-password/[token]` updates password -> **second-device session immediately invalidated (`user: null`)** -> reset replay blocked -> old password fails, new password succeeds.
5. Complete Bank Manager UX: inline player edit & persistence, safe soft-archive via accessible `ConfirmDialog`, submit pending application -> withdraw via `ConfirmDialog` -> re-apply -> concurrent double-withdraw safely yields `[200, 409]`, plus `390px` mobile zero-overflow checks across all new dashboard and onboarding routes.
