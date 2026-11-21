# Bank Sports League (BSL) — Mission 11 MVP Gap Analysis

**Date:** 2026-11-21  
**Target Repository:** `D:\AI\Bank Sports League` (branch `main`, base commit `25c9c3b`)  
**Scope:** Full route-by-route, API-by-API, database-RLS, tournament-engine, administrative-completeness, and RU/UZ localization audit prior to final acceptance testing.

---

## Route & Surface Audit Matrix

| Route | Auth Role | Functional Status (Pre-Fix) | Issues Identified |
| :--- | :--- | :--- | :--- |
| `/` (Homepage) | Public | Working cleanly | Clean static hero, live Match Center, RU/UZ verified. |
| `/banks` & `/banks/[slug]` | Public | Working cleanly | Directory search, verified bank profile, teams, awards, tooltip verified. |
| `/tournaments` & `/tournaments/[id]` | Public | Working with minor UX gap | Missing quick `"Apply from Bank"` CTA for logged-in `BANK_MANAGER` when `status === REGISTRATION_OPEN` (**GAP-11**). |
| `/matches/[id]` | Public | Working cleanly | Scoreboard, penalties, confirmation timestamp + author, events timeline verified. |
| `/rankings` | Public | Working cleanly | Season/sport filter, pilot methodology, history table, tooltip verified. |
| `/not-found` | Public | **Localization Defect** | 100% hardcoded Russian; completely ignores `UZ` locale (**GAP-06**). |
| `/login` | Public | Working cleanly | Protocol-aware cookies, `/api/auth/me` verification, localized errors verified. |
| `/register` | Public | **Duplicate Guard + UX Defects** | Allows duplicate `PENDING` applications for same email (**GAP-03**); English `hint="Minimum 8 characters"` and English fallback errors (**GAP-06**); missing confirm password check (**GAP-10**). |
| `/invite/[token]` | Public (Token) | **Redirect Race Defect** | Uses `router.push(target)` instead of verified full navigation `window.location.assign(target)` (**GAP-09**). |
| `/forgot-password` & `/reset-password/[token]` | Public (Token) | Working cleanly | Anti-enumeration, single-use token, full session revocation verified. |
| `/dashboard` | `BANK_MANAGER` | **Error Handling & Localization Defects** | `BankProfilePanel` lacks `catch` blocks on network failure, uses raw `<div>` instead of `ToastBanner`, hardcoded `"Описание (RU)"` / `"Tavsif (UZ)"` and English fallbacks (**GAP-06**, **GAP-08**). |
| `/dashboard/teams` | `BANK_MANAGER` | **Feedback & Error Handling Defects** | `TeamsPanel` lacks success toast on team creation & player addition, lacks `catch` blocks on `fetch()`, English fallback errors (**GAP-06**, **GAP-08**). |
| `/dashboard/applications` | `BANK_MANAGER` | **Multi-Team Roster Bug + Re-Apply Snapshot Bug** | Renders ALL bank players instead of `teamFilteredPlayers` (**GAP-02**); re-applying after withdrawal leaves removed players in `team_rosters` (**GAP-01d**); lacks success toast, inline roster-count validation, and `catch` blocks (**GAP-02**, **GAP-08**). |
| `/organizer` | `ORGANIZER`, `SUPER_ADMIN` | **Major Functional & Localization Gaps** | Missing tournament edit UI (rules/dates/roster limits) (**GAP-04a**); missing match status controls (Postpone/Cancel/Reschedule) (**GAP-04b**); missing `ConfirmDialog` before irreversible tournament completion (**GAP-04c**); missing scorer/note inputs on match events (**GAP-04d**); missing `advancingCount` input & group standings summary (**GAP-04e**); missing optional review note on entry rejection (**GAP-05d**); ~30 hardcoded Russian/English strings breaking `UZ` mode (**GAP-06**). |
| `/admin` | `SUPER_ADMIN` | **Admin Control & Form Bugs** | Missing user active/inactive badge & Deactivate/Activate toggle (**GAP-05a**); role change to `BANK_MANAGER` allows `bank_id = NULL` (**GAP-05b**); forms clear user input even on failed API responses (**GAP-05c**); missing `ConfirmDialog` for Bank Suspension / Application Rejection + optional review note (**GAP-05d**); hardcoded Russian toast messages & English `"Dev mail sink link:"` (**GAP-06**). |

---

## Detailed Gap Register

### GAP-01 — Tournament Engine Edge Cases (`CANCELLED` Guards, Stale Penalties, League 0-Match Completion, Re-Apply Roster Snapshot)
- **Severity:** **HIGH**
- **Files:** `src/lib/db/tournament-ops.ts`, `src/app/api/matches/[id]/status/route.ts`, `src/app/api/tournaments/[id]/entries/route.ts`, `src/lib/validation/schemas.ts`, `supabase/migrations/0005_*.sql`
- **Reproduction Steps:**
  1. Cancel a tournament (`status = 'CANCELLED'`) or cancel an individual match (`status = 'CANCELLED'`), then `POST /api/matches/[id]/result` — `confirmMatchResultTx` currently only blocks `tournament_status === "COMPLETED"` and silently overwrites a `CANCELLED` match/tournament to `FINISHED`.
  2. Confirm a knockout draw with penalties (`1 : 1`, Pen `5 : 4`), then amend the regulation score to `2 : 1` while leaving penalty fields populated — `confirmMatchResultTx` persists `2 : 1 (Pen 5 : 4)` even though penalties are invalid on a non-drawn match.
  3. Create a `LEAGUE` tournament, schedule 1 match, cancel it, and call `POST /api/tournaments/[id]/complete` — completes with 0 finished matches.
  4. Withdraw a `PENDING` tournament entry and re-submit with a smaller/different player list — `POST /api/tournaments/[id]/entries` inserts new `team_rosters` rows with `ON CONFLICT DO NOTHING` without removing deselected players from the previous unapproved submission.
  5. Create a tournament with `minRosterSize > maxRosterSize` or `startsAt > endsAt` — `createTournamentSchema` accepts inverted bounds.
- **Expected Behavior:**
  - Reject result confirmation on `CANCELLED` tournaments and `CANCELLED` matches (`409`).
  - Reject status changes on `CANCELLED` tournaments (`409`).
  - Clear `homePenalties`/`awayPenalties` to `null` (or reject mismatch) when a knockout match is decided in regulation (`homeScore !== awayScore`), preventing `2 : 1 (Pen 5 : 4)` corruption.
  - Require at least 1 confirmed `FINISHED` match before `completeTournamentTx` can finalize any tournament.
  - Cleanly replace unapproved `team_rosters` snapshot rows on `WITHDRAWN -> PENDING` re-submission (via tightly scoped RLS helper `bsl_entry_is_unapproved` in migration `0005` so approved/historical rosters stay 100% immutable).
  - Validate `minRosterSize <= maxRosterSize` and `startsAt <= endsAt` in `createTournamentSchema` and `PATCH /api/tournaments/[id]`.
- **Recommended Fix:** Harden `tournament-ops.ts`, `matches/[id]/status/route.ts`, `entries/route.ts`, `schemas.ts`, and add migration `0005`.

### GAP-02 — Bank Manager Multi-Team Roster Checkbox Bug & Missing Submission Feedback
- **Severity:** **HIGH**
- **File:** `src/components/dashboard/applications-panel.tsx:55-60, 83-110, 211`
- **Reproduction Steps:**
  1. As a `BANK_MANAGER` with 2 teams (Team A and Team B), open `/dashboard/applications`.
  2. Switch the team dropdown from Team A to Team B.
  3. Observe line 211 renders `players.map(...)` instead of `teamFilteredPlayers.map(...)`, showing all Team A players alongside Team B players.
  4. Submit a valid tournament application — page refreshes silently with no localized success confirmation toast.
- **Expected Behavior:** Only players belonging to the selected team (or unassigned bank players) are displayed; inline localized feedback confirms submission (`entrySubmitted`) and validates roster count bounds before request submission.
- **Recommended Fix:** Render `teamFilteredPlayers`, add localized `entrySubmitted` notice, client-side bounds check, and `catch` error handling.

### GAP-03 — Duplicate `PENDING` Bank Applications Permitted for Same Email
- **Severity:** **HIGH**
- **Files:** `src/app/api/bank-applications/route.ts`, `supabase/migrations/0005_*.sql`
- **Reproduction Steps:**
  1. Submit `/register` with `rep@newbank.example`.
  2. Submit `/register` a second time with the exact same `rep@newbank.example` before Super Admin approves the first.
  3. Both succeed with `201 Created`, creating duplicate rows in `/admin` verification queue; approving the second crashes with `409`.
- **Expected Behavior:** Database partial unique index `bank_applications_pending_email_unique_idx` on `bank_applications (LOWER(applicant_email)) WHERE status = 'PENDING'` prevents duplicate pending applications and returns a clear `409 Conflict` without loosening RLS on `bank_applications`.
- **Recommended Fix:** Add partial unique index in migration `0005` and return a clear localized error on `409` in `RegisterForm`.

### GAP-04 — Organizer Console Missing Core MVP Tournament & Match Controls
- **Severity:** **HIGH**
- **Files:** `src/components/organizer/organizer-console.tsx`, `src/app/api/tournaments/[id]/route.ts`, `src/app/organizer/page.tsx`
- **Reproduction Steps:**
  1. Open `/organizer` and create a tournament — cannot set `maxRosterSize`, `startsAt`, `endsAt`, `descriptionRu/Uz`, or `rulesUz`.
  2. Select an existing tournament — cannot edit tournament details (`rulesRu`, `rulesUz`, `descriptionRu`, `descriptionUz`, `maxTeams`, `minRosterSize`, `maxRosterSize`, `startsAt`, `endsAt`) even though `PATCH /api/tournaments/[id]` exists.
  3. Try to postpone, cancel, or reschedule a match — only a `"LIVE"` button is shown; `POSTPONED`, `CANCELLED`, and `SCHEDULED` transitions from `PATCH /api/matches/[id]/status` are completely inaccessible in the UI.
  4. Click `"Официально завершить турнир и начислить рейтинг"` — executes immediately with no `ConfirmDialog`.
  5. Open `"+ Добавить событие матча"` — cannot select a player or enter an event note even though `/matches/[id]` displays player name and note.
  6. Create a group — `advancingCount` is hardcoded to `2` with no input, and current group rosters/standings are not displayed in `/organizer`.
- **Expected Behavior:** Organizers can edit open tournament details, manage full match lifecycle statuses (`SCHEDULED` / `LIVE` / `POSTPONED` / `CANCELLED` + kickoff time/venue), confirm irreversible tournament completion via `ConfirmDialog`, enter optional rejection notes on entries, select players/notes on match events, configure group `advancingCount`, and view group memberships directly in `/organizer`.
- **Recommended Fix:** Expand `PATCH /api/tournaments/[id]` validation safely for non-completed tournaments and wire complete, clean, bilingual RU/UZ controls + `ConfirmDialog` + `ToastBanner` in `OrganizerConsole`.

### GAP-05 — Admin Console Missing User Deactivation, `BANK_MANAGER` Bank Integrity, Destructive Confirmations & Form Reset Bug
- **Severity:** **HIGH**
- **Files:** `src/components/admin/admin-console.tsx`, `src/app/api/admin/users/[id]/route.ts`
- **Reproduction Steps:**
  1. Open `/admin` -> Users table: no `is_active` badge and no Deactivate / Activate button exists despite `PATCH /api/admin/users/[id]` supporting `isActive` and revoking sessions.
  2. Change a `GUEST` or `ORGANIZER` user's role to `BANK_MANAGER` — API saves `bank_id = NULL`, leaving the user stranded on `/dashboard`.
  3. Submit "Create Bank" or "Create Venue" with invalid data (e.g., short 1-char code or duplicate email) — `admin-console.tsx` unconditionally clears all form inputs even after receiving `400`/`409`.
  4. Click "Suspend Bank" or "Reject Application" — executes immediately with no `ConfirmDialog` and no option to enter `reviewNotes` for rejected applications.
- **Expected Behavior:**
  - `PATCH /api/admin/users/[id]` rejects assigning `BANK_MANAGER` without a valid `bankId` (`400`) and blocks self-deactivation (`400`).
  - `/admin` Users table shows active/inactive status, bank selector for `BANK_MANAGER` role, and Deactivate/Activate button (with `ConfirmDialog`).
  - `apiCall` returns `boolean` so form state is cleared ONLY on success.
  - Suspending a bank or rejecting a bank application opens a `ConfirmDialog` (with optional rejection reason for applications).
- **Recommended Fix:** Harden `PATCH /api/admin/users/[id]` and upgrade `AdminConsole` with proper return checks, user status toggle, bank assignment, and `ConfirmDialog`.

### GAP-06 — Hardcoded Russian & English Strings Breaking Uzbek (`O‘RQ-1184`) Localization
- **Severity:** **HIGH**
- **Files:** `src/app/not-found.tsx`, `src/components/organizer/organizer-console.tsx`, `src/components/admin/admin-console.tsx`, `src/components/dashboard/bank-profile-panel.tsx`, `src/components/dashboard/teams-panel.tsx`, `src/components/dashboard/applications-panel.tsx`, `src/components/auth/register-form.tsx`, `src/i18n/ru.ts`, `src/i18n/uz.ts`
- **Reproduction Steps:** Switch locale to `UZ` and visit `/non-existent-page`, `/organizer`, `/admin`, `/dashboard`, `/register`. Dozens of Russian labels/toasts and English fallbacks appear.
- **Expected Behavior:** 100% of static UI strings, form labels, validation hints, table headers, and toast notifications are localized in both Russian (`ru`) and updated Uzbek Latin (`uz`, Law `O‘RQ-1184`: `Ö, ö, Ğ, ğ, Ş, ş, Ç, ç` with preserved tutuq sign `'`).
- **Recommended Fix:** Move every remaining hardcoded string into `src/i18n/ru.ts` and `src/i18n/uz.ts`, make `not-found.tsx` async using `getServerI18n()`, and enforce full coverage via our automated `O‘RQ-1184` localization unit test.

### GAP-07 — `PATCH /api/admin/users/[id]` Missing Self-Deactivation Guard
- **Severity:** **MEDIUM**
- **File:** `src/app/api/admin/users/[id]/route.ts:19-21`
- **Reproduction Steps:** `SUPER_ADMIN` sends `PATCH /api/admin/users/<ownId>` with `{ roleCode: "SUPER_ADMIN", isActive: false }` — revokes own sessions and locks themselves out!
- **Expected Behavior:** Return `400` if `targetUserId === actor.id && input.isActive === false`.
- **Recommended Fix:** Add explicit self-deactivation guard in `PATCH /api/admin/users/[id]`.

### GAP-08 — Missing Network Error `catch` Handlers & Unified `ToastBanner` / `Button loading` States
- **Severity:** **MEDIUM**
- **Files:** `bank-profile-panel.tsx`, `teams-panel.tsx`, `applications-panel.tsx`, `organizer-console.tsx`
- **Reproduction Steps:** Trigger a network interruption during any Bank Manager mutation — unhandled promise rejection occurs because `try { ... } finally { ... }` has no `catch`.
- **Expected Behavior:** Every client mutation wraps `fetch` in `try / catch / finally`, surfaces a localized network error via dismissible `ToastBanner`, and uses `Button loading={...}` consistently.
- **Recommended Fix:** Add `catch` handlers, `ToastBanner`, and `loading` states across all dashboard and organizer panels.

### GAP-09 — `AcceptInviteForm` Uses `router.push` Instead of Verified Full Navigation
- **Severity:** **MEDIUM**
- **File:** `src/components/auth/accept-invite-form.tsx:76-77`
- **Reproduction Steps:** Accept an invitation on `/invite/[token]` — `router.push(target); router.refresh()` can hit the same stale Next.js App Router redirect cache race fixed in `LoginForm` during Mission 9.
- **Expected Behavior:** Use `window.location.assign(target)` (after `credentials: "same-origin"`) so the fresh `bsl_session` cookie is guaranteed on first navigation to `/admin`, `/organizer`, or `/dashboard`.
- **Recommended Fix:** Update `AcceptInviteForm` redirect to `window.location.assign(target)`.

### GAP-10 — `RegisterForm` Missing Password Confirmation Field
- **Severity:** **LOW**
- **File:** `src/components/auth/register-form.tsx`
- **Reproduction Steps:** A bank representative typing a password with a typo during `/register` has no confirmation check and cannot log in after Super Admin approval without running forgot-password.
- **Expected Behavior:** Include an optional or required `confirmPassword` check with localized `t.auth.passwordsMismatch` validation (keeping existing E2E form selectors backward-compatible or cleanly updating them). *(Note: to ensure existing tests/workflows work seamlessly and users don't make typos, we add `confirmPassword` with clear `#reg-confirm-password` ID and update E2E test 2 accordingly!)*

### GAP-11 — Bank Manager Quick-Apply CTA on Public Tournament Detail Page
- **Severity:** **LOW**
- **File:** `src/app/tournaments/[id]/page.tsx`
- **Reproduction Steps:** Log in as `BANK_MANAGER`, browse `/tournaments/[id]` for a `REGISTRATION_OPEN` tournament — no direct link leads to `/dashboard/applications`.
- **Expected Behavior:** Show a clean secondary CTA button linking to `/dashboard/applications` when a verified `BANK_MANAGER` views a `REGISTRATION_OPEN` tournament.
