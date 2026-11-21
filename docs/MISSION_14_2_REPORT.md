# Bank Sports League — Mission 14.2 Report
## Telegram Support & Password Recovery Fix

**Date:** 2026-11-21  
**Project:** `D:\AI\Bank Sports League`  
**Base Commit (Mission 14.1):** `bb9766f`  
**Verified Code & Tests Commit:** `becbf1a` (`feat(support,auth): add configurable Telegram support links and fix local password recovery UX`)  
**Scope:** Local implementation and verification only (no deployment, no hosting/domain/SMTP purchases, no Telegram bot created; `D:\AI\Backups` untouched).

---

## 1. Executive Summary

Both user requests for Mission 14.2 are implemented and verified:

1. **Telegram Support (`@Xabibullayev_007` / `https://t.me/Xabibullayev_007`):** Added a single configurable support module (`src/lib/config/support.ts`) and reusable accessible UI component (`src/components/support/telegram-support-link.tsx`) across the global footer, authentication and recovery pages, and all role-based user dashboards, complete with one-click username copy, secure external link attributes, mobile/desktop responsiveness, and Russian + Uzbek Latin (`O‘RQ-1184`) localization.
2. **Password Recovery Investigation & Fix:** Identified the exact root causes behind `"When I clicked Forgot Password, I never received the password reset link by email"`, fixed error-handling and UX gaps in `ForgotPasswordForm` and `/api/auth/forgot-password`, added transparent non-enumerating local mail-sink guidance for local/demo runs, and verified the complete 9-step password recovery lifecycle end-to-end.

---

## 2. Task 1 — Telegram Support Implementation

### 2.1 Single Configurable Source

- **Module:** `src/lib/config/support.ts` (`getSupportTelegramConfig()`)
- **Environment Variable:** `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME` (documented in `.env.example` and `deploy/.env.prod.example`)
- **Default Value:** `Xabibullayev_007` → handle `@Xabibullayev_007`, URL `https://t.me/Xabibullayev_007`
- **Input Sanitization:** Accepts bare usernames, `@username`, or `https://t.me/<username>`, strips query/path suffixes, validates strictly against `/^[A-Za-z0-9_]{5,32}$/`, and safely falls back to `Xabibullayev_007` on invalid or malicious inputs (e.g. `javascript:` or path traversal).

### 2.2 Placements & Variants (`src/components/support/telegram-support-link.tsx`)

| Surface | Route(s) | Variant | Security & UX Behavior |
|---|---|---|---|
| Global Footer | All public & authenticated pages (`SiteFooter`) | `footer` | 4-column desktop / stacked mobile layout; displays `Telegram-поддержка` / `Telegram yordam`, `@Xabibullayev_007`, and copy button |
| Login | `/login` | `auth` | `"Связаться с администрацией"` / `"Ma'muriyat bilan boğlaniş"` panel with direct Telegram link and copyable `@Xabibullayev_007` |
| Password Recovery | `/forgot-password`, `/reset-password/[token]` | `auth` | Same `"Contact Administration"` panel available before and after submission, including invalid/expired/used token views |
| Invitation Acceptance | `/invite/[token]` | `auth` | Available alongside valid forms and invalid/expired/used invitation alerts |
| Bank Manager Dashboard | `/dashboard`, `/dashboard/teams`, `/dashboard/applications` | `compact` (+ `auth` on suspended bank alert) | Inline bar next to `DashboardNav`; full `"Contact Administration"` card shown if a bank account is suspended |
| Organizer Console | `/organizer` | `compact` | Header bar beside organizer title |
| Super Admin Console | `/admin` | `compact` | Header bar beside admin title |

### 2.3 Security, Accessibility & Localization Verification

- **Secure external navigation:** Every Telegram link uses `target="_blank" rel="noopener noreferrer"`.
- **Copy username:** Uses `navigator.clipboard.writeText` with a `textarea` + `document.execCommand("copy")` fallback, localized visual confirmation (`"Скопировано"` / `"Nusxalandi"`), and a screen-reader `aria-live="polite" aria-atomic="true"` announcer.
- **Localization (`src/i18n/ru.ts`, `src/i18n/uz.ts`):** All Uzbek strings follow Uzbekistan Law `O‘RQ-1184` (`Ö/ö`, `Ğ/ğ`, `Ş/ş`, `Ç/ç` with preserved tutuq sign `'`, e.g., `Qöllab-quvvatlaş`, `Ma'muriyat bilan boğlaniş`, `Telegram foydalanuvçi nomini nusxalaş`, `Nusxalandi`), verified automatically by the dictionary parity and alphabet unit test.
- **No Telegram bot:** Strictly static/configurable Telegram user contact links; no bot token, webhook, or bot service was created.
- **Responsive layout:** Verified zero horizontal overflow at `390px` (mobile) and `1280px` (desktop) in Playwright E2E.

---

## 3. Task 2 — Password Recovery Root Cause Analysis & Fixes

### 3.1 Actual Root Causes of Missing Reset Email

1. **Primary Cause — Local / Demo Mail Sink Mode (No External SMTP Configured):**
   - The repository contains no `.env` or `.env.local` file with SMTP credentials; `MAIL_TRANSPORT` is unset and intentionally defaults to `"sink"` in `src/lib/mail/mailer.ts` (`isSmtpTransportEnabled()` returns `false`).
   - Additionally, `scripts/start-demo.mjs` explicitly sets `MAIL_TRANSPORT="sink"` and `BSL_MAIL_SINK_DIR=".data/demo-mail-sink"`.
   - In `"sink"` mode, `sendMail()` writes JSON email envelopes to disk locally and **never connects to an external SMTP server** (Gmail, Outlook, Yandex, or corporate mail).
   - Previously, `ForgotPasswordForm` only displayed a generic `"Проверьте почту"` message without indicating that local mail-sink mode was active or where locally generated reset links were stored.

2. **Secondary Cause — Seeded Synthetic Accounts + Anti-Enumeration Design:**
   - Local development and demo environments seed synthetic `.example` user accounts rather than real external mailboxes.
   - Submitting an email address that does not match an active user in the database intentionally returns an identical HTTP `200 OK` response without creating a reset token or writing a mail-sink file. This prevents attackers from enumerating registered accounts, but explains why submitting a personal Gmail/Outlook address in local/demo mode produces no reset email unless that email belongs to an active user in the local database.

3. **UI & HTTP Response Defects Found and Fixed:**
   - `src/components/auth/forgot-password-form.tsx`: The `catch` block previously mapped network exceptions to `t.auth.rateLimited` instead of `t.auth.networkError`, and parsed `res.json()` without guarding against non-JSON responses. Fixed to validate email format client-side, handle malformed/empty responses safely, distinguish `400`, `429`, `5xx`, and network errors via `ToastBanner`, and display a localized non-enumerating Local Mail Sink notice (`role="note"`) strictly in non-production or `BSL_DEMO_MODE=true` when SMTP is disabled.
   - `src/app/forgot-password/page.tsx`: Computes `isLocalMailSink` and a safe relative display path (`mailSinkDisplayPath`) exclusively from server transport configuration — never from database lookup results (preserving anti-enumeration) and suppressed automatically in production builds when `BSL_DEMO_MODE !== "true"`.
   - `src/app/api/auth/forgot-password/route.ts`: Added `Cache-Control: no-store` header on responses.
   - `scripts/start-demo.mjs`: Added a non-secret startup line indicating `.data/demo-mail-sink` for local reset and invitation emails.

### 3.2 Core Security Verification of Reset Architecture

Audit of `src/lib/auth/onboarding.ts`, `src/app/api/auth/forgot-password/route.ts`, `src/app/api/auth/reset-password/route.ts`, and `src/app/api/auth/reset-password/[token]/route.ts` confirmed no core security defect:

- 32-byte cryptographically random reset tokens stored strictly as SHA-256 hashes in `password_reset_tokens`.
- 60-minute token TTL; issuing a new reset token invalidates prior unused tokens for the same user.
- Atomic `SELECT ... FOR UPDATE` token consumption prevents concurrent replay; replays return `409`, expired tokens return `410`, invalid/unknown tokens return `404`.
- Password update uses `scrypt` hashing and immediately revokes all active user sessions across devices (`revokeAllUserSessions`).
- Failed SMTP dispatch rolls back the newly generated token (`used_at = NOW()`) and logs only the non-secret error code (never tokens, emails, or passwords).
- Rate limiting enforced per IP (`10` req / `10 min`) and per normalized email (`5` req / `15 min`).

---

## 4. How to Find and Open Locally Generated Reset Links (Local / Demo Mode)

When running locally without an external SMTP server (`npm run demo:start`, `npm run demo:dev`, or `npm run dev`):

1. Open `/forgot-password` in the browser and enter the email of an **active account** present in your local/demo database (for example, one of the demo accounts listed in the terminal banner when running `npm run demo:start`, or a newly approved user).
2. Submit the form. You will see both the standard confirmation banner and the amber **Local Mail Sink** notice pointing to the local folder:
   - Demo launcher (`npm run demo:start` / `npm run demo:dev`): `D:\AI\Bank Sports League\.data\demo-mail-sink\`
   - Standard dev server (`npm run dev`): `D:\AI\Bank Sports League\.data\mail-sink\`
3. Open the newest `.json` file in that folder (named `<timestamp>-<id>.json`).
4. Locate the `"category": "password_reset"` envelope matching your account email and copy the path or URL from `"meta": { "resetUrl": "http://127.0.0.1:<port>/reset-password/<token>" }`.
5. Paste that URL into your browser, set a new password (8+ characters), and submit.
6. Sign in at `/login` with the new password (the link expires after 60 minutes and cannot be reused once consumed).

*(Note: Never share or commit `.data/` files; `.data/` is gitignored and local-only.)*

---

## 5. Verified 9-Step Password Recovery Workflow

Every step of the recovery workflow was verified automatically against the built application and database:

| Step | Verification Scenario | Result | Automated Evidence |
|---|---|---|---|
| 1 | Request password reset on `/forgot-password` for an active test account (and verify unknown external email yields identical UI with `0` sink files written) | **PASS** | Playwright E2E Test 8 (`tests/e2e/bsl-platform.spec.ts`) |
| 2 | Confirm password reset email envelope generated in configured local mail sink (`category: "password_reset"`, `Cache-Control: no-store`) | **PASS** | Playwright E2E Test 4 & Test 8 |
| 3 | Retrieve reset link from `.data/mail-sink/<file>.json` and verify `GET /api/auth/reset-password/[token]` returns `200`, `status: "valid"`, `expiresAt`, `Cache-Control: no-store` | **PASS** | Playwright E2E Test 8 |
| 4 | Open `/reset-password/[token]` in browser (with `PasswordInput` toggle & Telegram support link present) | **PASS** | Playwright E2E Test 4 & Test 8 |
| 5 | Submit new password and confirm localized success feedback | **PASS** | Playwright E2E Test 4 & Test 8 |
| 6 | Verify old password no longer works (`POST /api/auth/login` returns `401`) | **PASS** | Playwright E2E Test 4 & Test 8 |
| 7 | Verify new password succeeds (`POST /api/auth/login` returns `200`, redirects to dashboard) | **PASS** | Playwright E2E Test 4 & Test 8 |
| 8 | Verify reset token cannot be reused (UI shows `"уже была использована"` alert; `POST /api/auth/reset-password` returns `409`) | **PASS** | Playwright E2E Test 4 & Test 8; Vitest `onboarding-and-reset.test.ts` |
| 9 | Verify all pre-reset sessions are immediately revoked across devices (`/api/auth/me` returns `{ user: null }`) AND expired tokens are rejected (`410`) | **PASS** | Session revocation: Playwright E2E Test 4 & Test 8; Token expiration (`410`) & SMTP outage rollback: Vitest `onboarding-and-reset.test.ts` & `security-audit-and-recovery.test.ts` |

---

## 6. Real SMTP Requirements & Blockers (Production Email Delivery)

> **Honest Status:** External email delivery to real inboxes (Gmail, Outlook, corporate Uzbekistan bank mail servers) has **NOT** been tested and is **NOT** active in this local workspace because no external SMTP account, domain, or credentials are configured yet. No paid or trial SMTP service was purchased.

To enable real external password reset and invitation emails in production (see also `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` and `deploy/.env.prod.example`), the project owner must supply and configure:

1. **Application Environment Variables (on the production VPS only, never committed to Git):**
   - `MAIL_TRANSPORT=smtp`
   - `SMTP_HOST=<smtp-provider-host>`
   - `SMTP_PORT=587` (STARTTLS) or `465` (implicit TLS)
   - `SMTP_SECURE=false` (for port `587`) or `true` (for port `465`)
   - `SMTP_USER=<smtp-username>`
   - `SMTP_PASS=<smtp-password-or-app-token>`
   - `SMTP_FROM="Bank Sports League <no-reply@your-domain.uz>"`
   - `APP_URL=https://your-domain.uz` (strictly required in production to prevent Host-header injection in reset/invite links)
   - `NEXT_PUBLIC_SUPPORT_TELEGRAM_USERNAME=Xabibullayev_007` (can be updated anytime to an official league handle)

2. **DNS & Deliverability Prerequisites (for Gmail / Outlook / Bank Corporate Mail):**
   - Verified sending domain owned by BSL (e.g. `no-reply@bsl.uz`).
   - Valid **SPF**, **DKIM**, and **DMARC** DNS records configured for the chosen SMTP provider.
   - Outbound TCP port `587` or `465` permitted from the Uzbekistan VPS to the SMTP provider.

3. **Current Blockers Before External Email Testing:**
   - Production domain not yet provisioned.
   - External transactional SMTP provider/mailbox credentials not yet supplied by the project owner.
   - Once credentials and domain DNS records are available on the production server, perform a live smoke test against both Gmail and corporate/Outlook recipients before public launch.

---

## 7. Complete Verification Suite Results

All checks were executed locally against the final code in commit `becbf1a`:

| Check | Command | Result |
|---|---|---|
| TypeScript check | `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| ESLint check | `npm run lint` (`eslint`) | **PASS** (0 errors, 0 warnings) |
| Unit + Integration + RLS tests | `npm run test` (`vitest run`) | **PASS** — **9/9 files, 52/52 tests passed** (includes `rls-restricted-role.test.ts` 8/8, `onboarding-and-reset.test.ts` 3/3, `security-and-validation.test.ts` 16/16 including Telegram config sanitization & Uzbek `O‘RQ-1184` validation) |
| Production dependency audit | `npm audit --omit=dev` | **PASS** — `0` vulnerabilities |
| Full dependency audit | `npm audit` | **PASS** — `0` vulnerabilities |
| Static UI check | PowerShell scan for `transition-all` in `src/` | **PASS** — `0` matches |
| Production build | `npm run build` (`next build --webpack`) | **PASS** — clean build of all routes |
| Playwright E2E suite | `npx playwright test --reporter=list` (against built production server on `127.0.0.1:3006`) | **PASS** — **8/8 tests passed** (`1.0m`), including Test 8 (Telegram support RU/UZ/copy/mobile + full local password recovery lifecycle) |

---

## 8. Files Changed in Mission 14.2

- **Added:**
  - `src/lib/config/support.ts`
  - `src/components/support/telegram-support-link.tsx`
  - `docs/MISSION_14_2_REPORT.md`
- **Updated:**
  - `.env.example`, `deploy/.env.prod.example`, `scripts/start-demo.mjs`
  - `src/i18n/ru.ts`, `src/i18n/uz.ts`
  - `src/components/layout/site-footer.tsx`, `src/components/dashboard/dashboard-nav.tsx`, `src/components/auth/forgot-password-form.tsx`
  - `src/app/login/page.tsx`, `src/app/forgot-password/page.tsx`, `src/app/reset-password/[token]/page.tsx`, `src/app/invite/[token]/page.tsx`
  - `src/app/dashboard/page.tsx`, `src/app/organizer/page.tsx`, `src/app/admin/page.tsx`
  - `src/app/api/auth/forgot-password/route.ts`
  - `tests/unit/security-and-validation.test.ts`, `tests/e2e/bsl-platform.spec.ts`
