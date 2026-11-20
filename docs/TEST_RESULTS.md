# Bank Sports League (BSL) — Verification & Test Results

> Executed following **ECC Verification Loop** (`verification-loop.md`), **Vercel Verification**, **Hallmark v2.0.0**, and **Taste v2.5.1** checklists on `2026-11-20`.

## Summary Verification Report

```text
VERIFICATION REPORT
==================

Build:      PASS  (next build --webpack, 44 App Router routes + API handlers, 0 errors)
Types:      PASS  (tsc --noEmit, 0 errors)
Lint:       PASS  (eslint with next/core-web-vitals + next/typescript, 0 errors, 0 warnings)
Unit+Int:   PASS  (16/16 passed across 3 Vitest suites; Domain Engine coverage: 92.3% stmts, 100% funcs)
E2E:        PASS  (2/2 Playwright Chrome suites passed in 13.5s, 0 console/page errors)
Security:   PASS  (0 secret/console leaks; CSRF, rate-limit, magic-byte upload, RBAC & PostgreSQL RLS verified)
Responsive: PASS  (0 horizontal overflow at 390px, 1280px, 1440px, 1920px; 1280x800 fold & 1360px cap verified)

Overall:    READY FOR STAGING / PRODUCTION PROVISIONING
Target:     NOT PERFORMED (external production PostgreSQL / Uzbekistan VPS credentials not yet supplied)
Next step:  Provision PostgreSQL instance (verify Uzbekistan Law No. ZRU-547 localization), run `npm run db:migrate` & `npm run db:bootstrap-admin`, and execute staging smoke check.
```

---

## 1. Automated Test Breakdown

### A. Unit Tests (`tests/unit/tournament-engine.test.ts` & `tests/unit/security-and-validation.test.ts`)
- **Result:** `14/14 PASSED`
- Covered:
  - Football standings (`W=3, D=1, L=0`, GD, GF, ignoring unconfirmed/LIVE matches)
  - Unresolved tie detection (`needsOrganizerTiebreak: true`) + explicit organizer resolution
  - Knockout match progression & rejection of knockout draw without penalty shootout
  - Match status transition rules (`SCHEDULED -> LIVE -> FINISHED`, preventing silent regression)
  - Bank Ranking Engine pilot policy (`100/70/50/30/10`), single counted team per bank enforcement, multi-tournament tie-breaking
  - `scrypt` password hashing/verification, PNG/JPEG/WebP magic-byte check & SVG XSS rejection, sliding-window rate limiting
  - CSRF same-origin enforcement, `Asia/Tashkent` (`UTC+5`) formatting, Cyrillic-to-Latin slugification, Zod schemas

### B. PostgreSQL Integration & RLS Security Tests (`tests/integration/full-lifecycle-and-security.test.ts`)
- **Result:** `2/2 PASSED` against real PostgreSQL DDL (`0001_initial_schema.sql` + `0002_rls_policies.sql`)
- Covered:
  - Clean migration produces `0` fictional banks and `0` fictional tournaments (only static `roles` & `sports`)
  - Full persistent lifecycle: `bank_applications` -> `SUPER_ADMIN` approval -> verified `banks` + `BANK_MANAGER` user -> `teams` -> duplicate second team per bank blocked by partial unique index (`23505`) -> group stage match confirmation + standings recomputation -> knockout final penalty resolution -> tournament completion & immutable `ranking_awards` -> repeated completion rejected (`409`) -> immutable `audit_logs`
  - **Database-level PostgreSQL RLS test:** non-superuser role `bsl_rls_tester` running under Bank A's session context was blocked (`0 rows updated`) from modifying Bank B's team record directly in SQL
  - Unassigned Organizer B blocked with `403 AuthorizationError`

### C. Playwright Browser E2E & Responsive Verification (`tests/e2e/bsl-platform.spec.ts`)
- **Result:** `2/2 PASSED (13.5s)` running in headless Google Chrome against built Next.js production server (`127.0.0.1:3005`)
- Covered:
  - Desktop `1280×800` hero fold check (H1 + CTAs + Match Center visible without scrolling; zero second section peeking)
  - Zero horizontal overflow at `390×844`, `1280×800`, `1440×900`, `1920×1080`
  - Capped container width `<= 1360px` at `1920×1080`
  - Live RU ↔ UZ-Latin locale switching verified in DOM
  - Public routes (`/`, `/banks`, `/tournaments`, `/tournaments/[id]`, `/rankings`) with `0` console errors and `0` page errors
  - Live end-to-end onboarding & security flow: submit `/register` bank application -> `SUPER_ADMIN` login & approve on `/admin` -> log out -> new `BANK_MANAGER` login -> create team & register player on `/dashboard/teams` -> reload page persistence check -> verify `/admin` redirects away and `POST /api/admin/seasons` returns `403`

---

## 2. Visual & Hallmark/Taste Audit Notes
Inspected live rendered screenshots (`1280×800` desktop hero, `390×844` mobile homepage, `1440×900` completed Spring Cup tournament detail, `1440×900` bank rankings):
- Confirmed `Tektur` Cyrillic/Latin display typography, `Golos Text` body/tables, `JetBrains Mono` tabular scores, and `#10151F`/`#1A2433`/`#E11D38` OKLCH tokens.
- Caught & resolved during visual QA:
  1. Added `src/app/icon.svg` to eliminate browser `/favicon.ico` 404 console error.
  2. Set `lg:min-h-[calc(100dvh-72px)]` on homepage hero so the second section heading no longer peeks into the `1280×800` fold.
  3. Replaced reused `Начало матча` column label in ranking award history tables with dedicated localized `Дата начисления` / `Berilgan sana`.
