# Bank Sports League (BSL) — Mission 14.1 Report
## Password Visibility & Tournament Management Controls

- **Project:** Bank Sports League (`D:\AI\Bank Sports League`)
- **Base Commit:** `bccb19b` (post-Mission 14 infrastructure planning)
- **Implementation, Migration & Tests Commit:** `93670be` (`93670be9b5aa7c31e10ebd206d7b0d964568e9b4`)
- **Deployment / Hosting Action Taken:** None (code & safe local verification only; `D:\AI\Backups` untouched; zero demo passwords or secrets exposed)

---

## 1. Schema Audit & Implemented Functionality

### Schema Audit Conclusion
Inspected `supabase/migrations/0001_initial_schema.sql` through `0005_pending_bank_app_unique_and_unapproved_roster_rls.sql`. The database contains `seasons`, `sports`, `tournaments` (`format`: `GROUP_AND_KNOCKOUT`, `LEAGUE`, `KNOCKOUT`), `tournament_entries`, `tournament_groups`, `group_memberships`, `matches`, `match_events`, `team_rosters`, `ranking_awards`, `users`, `banks`, `teams`, `players`, and `audit_logs`. **No separate `leagues` entity exists**, so no new League model was invented.

### Task 1 — Accessible Password Visibility Toggle (`PasswordInput`)
- Created reusable [`src/components/ui/password-input.tsx`](../src/components/ui/password-input.tsx) wrapping BSL's standard dark `Input` with `Eye` / `EyeOff` icons from `lucide-react`.
- **Properties preserved across all 7 password fields in 5 forms:**
  1. Login ([`src/components/auth/login-form.tsx`](../src/components/auth/login-form.tsx)) — `#login-password` (`autoComplete="current-password"`)
  2. Bank Registration ([`src/components/auth/register-form.tsx`](../src/components/auth/register-form.tsx)) — `#reg-password` (`autoComplete="new-password"`)
  3. Invitation Acceptance ([`src/components/auth/accept-invite-form.tsx`](../src/components/auth/accept-invite-form.tsx)) — `#invite-password` and `#invite-confirm-password` (`autoComplete="new-password"`)
  4. Password Reset ([`src/components/auth/reset-password-form.tsx`](../src/components/auth/reset-password-form.tsx)) — `#reset-password` and `#reset-confirm-password` (`autoComplete="new-password"`)
  5. Super Admin Direct Bank Creation ([`src/components/admin/admin-console.tsx`](../src/components/admin/admin-console.tsx)) — `#adm-rep-pass` (`autoComplete="new-password"`)
- Defaults strictly to `type="password"`, toggles via pointer click or keyboard (`Tab` + `Enter`/`Space`) using `type="button"` (never submits enclosing form), exposes localized screen-reader labels (`aria-label`, `aria-pressed`, `aria-controls`) in Russian (`Показать пароль` / `Скрыть пароль`) and Uzbek `O‘RQ-1184` (`Parolni körsatiş` / `Parolni yaşiriş`), preserves HTML validation & password-manager autofill, and never logs or persists password state.

### Tasks 2–4 — Tournament, Team Entry & Participant Management Controls
- **Organizer Console (`/organizer` — [`organizer-console.tsx`](../src/components/organizer/organizer-console.tsx)):**
  - Displays archived tournaments alongside active tournaments (`includeArchived: true`) with an explicit `Archived` badge and read-only archived notice banner.
  - Added explicit header lifecycle actions with `ConfirmDialog` confirmations, loading states, and toast feedback: **Delete draft** (shown only for clean drafts), **Cancel tournament**, **Archive**, and **Restore**.
  - Added **Remove from tournament** per team entry (removes tournament participation/group/tournament-roster rows only — global bank & team remain untouched).
  - Added collapsible per-entry **Tournament Roster** view displaying every registered player (`#jersey`, full name, localized position) with **Remove from roster** action + `ConfirmDialog`.
- **Super Admin Console (`/admin` — [`admin-console.tsx`](../src/components/admin/admin-console.tsx)):**
  - Added a dedicated **Tournament Management** (`Управление турнирами` / `Turnirlarni boşqariş`) table covering all platform tournaments (including archived) with organizer name, status + archived badge, entry/match counts, **Open in Console** link, **Delete draft**, **Cancel tournament**, **Archive**, and **Restore** controls — all guarded by `ConfirmDialog`.
  - Preserved existing **Users & Roles** administrative deactivation/reactivation controls (with `ConfirmDialog`, self-deactivation guard, and immediate session revocation).
- **Public Tournament Views (`/`, `/tournaments`, `/tournaments/[id]`, `/rankings`):**
  - Archived tournaments are excluded from default public lists (`listTournaments()`) and bank registration lists (`openTournaments`), while direct `/tournaments/[id]` historical views show an `Archived` badge and preserve all final scores, brackets, and season `/rankings` points intact.

---

## 2. Permission Matrix (Server-Side + PostgreSQL RLS)

| Action | API Endpoint | `SUPER_ADMIN` | Assigned `ORGANIZER` | Unrelated `ORGANIZER` | `BANK_MANAGER` | `GUEST` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Delete clean draft tournament** | `DELETE /api/tournaments/[id]` | Allowed *(draft w/ 0 deps only)* | Allowed *(own draft w/ 0 deps only)* | **Blocked (`403` + RLS)** | **Blocked (`403` + RLS)** | **Blocked (`401`)** |
| **Cancel open/active tournament** | `POST /api/tournaments/[id]/lifecycle` (`CANCEL`) | Allowed *(non-completed)* | Allowed *(own non-completed)* | **Blocked (`403` + RLS)** | **Blocked (`403` + RLS)** | **Blocked (`401`)** |
| **Archive / Restore tournament** | `POST /api/tournaments/[id]/lifecycle` (`ARCHIVE` / `RESTORE`) | Allowed *(all)* | Allowed *(own only)* | **Blocked (`403` + RLS)** | **Blocked (`403` + RLS)** | **Blocked (`401`)** |
| **Remove team from tournament** | `DELETE /api/tournaments/[id]/entries/[entryId]` | Allowed *(no active/finished matches)* | Allowed *(own, no active/finished matches)* | **Blocked (`403` + RLS)** | **Blocked (`403` + RLS)** | **Blocked (`401`)** |
| **Remove player from tournament roster** | `DELETE /api/tournaments/[id]/entries/[entryId]/players/[playerId]` | Allowed *(unstarted team, `>= min_roster_size`)* | Allowed *(own, unstarted team, `>= min_roster_size`)* | **Blocked (`403` + RLS)** | **Blocked (`403` + RLS)** | **Blocked (`401`)** |
| **Withdraw own `PENDING` application** | `POST /api/tournaments/[id]/entries/[entryId]/withdraw` | Allowed | **Blocked (`403`)** | **Blocked (`403`)** | Own verified bank only | **Blocked (`401`)** |
| **Deactivate / Reactivate platform user** | `PATCH /api/admin/users/[id]` | Allowed *(non-self)* | **Blocked (`403`)** | **Blocked (`403`)** | **Blocked (`403`)** | **Blocked (`401`)** |

---

## 3. Database Changes (Forward-Only Migration `0006`)

Added [`supabase/migrations/0006_tournament_archive_and_removal_rls.sql`](../supabase/migrations/0006_tournament_archive_and_removal_rls.sql) (non-breaking, additive, zero data loss):
1. **Archive columns on `tournaments`:** `archived_at TIMESTAMPTZ`, `archived_by UUID REFERENCES users(id) ON DELETE SET NULL`, `archive_reason TEXT`, plus partial index `tournaments_archived_at_idx WHERE archived_at IS NULL` and `tournaments_archived_by_idx`.
2. **`SECURITY DEFINER SET search_path = ''` RLS helper functions** (granted to `bsl_app_runtime`):
   - `public.bsl_tournament_is_deletable_draft(UUID)` — true only when `archived_at IS NULL`, `status IN ('UPCOMING', 'REGISTRATION_OPEN')`, and zero rows exist in `tournament_entries`, `matches`, and `ranking_awards`.
   - `public.bsl_tournament_is_open_for_roster_edit(UUID)` — true only when `archived_at IS NULL` and `status NOT IN ('COMPLETED', 'CANCELLED')`.
3. **Strict PostgreSQL RLS `DELETE` policies:**
   - `tournaments_organizer_delete` on `tournaments` (requires `SUPER_ADMIN` or assigned `ORGANIZER` AND `bsl_tournament_is_deletable_draft`).
   - `tournament_entries_delete` on `tournament_entries` (requires `SUPER_ADMIN` or assigned `ORGANIZER` AND `bsl_tournament_is_open_for_roster_edit`).
   - Updated `team_rosters_tenant_delete` on `team_rosters` allowing assigned `ORGANIZER` to delete **strictly tournament-scoped rows (`tournament_id IS NOT NULL`)** on own open tournaments, while **blocking global squad deletion (`tournament_id IS NULL`)** and preserving migration `0005`'s exact `BANK_MANAGER` rule.

---

## 4. Safety Restrictions & Integrity Guarantees

1. **Clean Draft Deletion Only:** Hard deletion is strictly rejected (`409` + RLS `0` rows) if the tournament is `ACTIVE`, `COMPLETED`, `CANCELLED`, archived, or has any `tournament_entries`, `matches`, or `ranking_awards`. Confirmation dialog states verbatim: `"Вы действительно хотите удалить этот турнир? Это действие нельзя отменить."` (with Uzbek `O‘RQ-1184` equivalent).
2. **Safe Active Cancellation:** Cancelling sets `status = 'CANCELLED'` and cancels only unplayed `SCHEDULED`/`POSTPONED` matches while preserving completed matches and audit logs; completed tournaments cannot be cancelled (`409`).
3. **Non-Destructive Archival & Restoration:** Archiving sets `archived_at` without altering `status`, match scores, `champion_team_id`, `ranking_awards`, or `audit_logs`. Archived tournaments are read-only until restored; confirmation dialogs explicitly distinguish archival from permanent deletion.
4. **Confirmed Historical Roster Lock & Squad Rules:**
   - Team removal is blocked (`409`) if the team has any non-cancelled matches, match events, or ranking awards in the tournament; when allowed, only tournament-scoped `group_memberships`, `team_rosters`, and `tournament_entries` are removed while the bank, global `teams` record, and global players stay untouched.
   - Individual participant removal is blocked (`409`) if the tournament is closed/archived, if the team already has `LIVE` or `FINISHED` matches, if the player has recorded `match_events`, or if removal would drop the roster below `min_roster_size`. Global `players` and active squad (`tournament_id IS NULL`) remain untouched.
5. **Concurrency & Audit Logging:** Every removal/lifecycle transaction uses `FOR UPDATE` row locking and `DELETE ... RETURNING id`, handling repeated/concurrent deletions cleanly with `404`/`409` and writing immutable `audit_logs` (`TOURNAMENT_DELETED`, `TOURNAMENT_CANCELLED`, `TOURNAMENT_ARCHIVED`, `TOURNAMENT_RESTORED`, `TOURNAMENT_TEAM_REMOVED`, `TOURNAMENT_PARTICIPANT_REMOVED`).

---

## 5. Verification & Test Results

All verification gates were executed after the final Mission 14.1 code changes:

| Verification Gate | Command / Scope | Exact Result |
| :--- | :--- | :---: |
| **TypeScript Check** | `npm.cmd run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| **ESLint Check** | `npm.cmd run lint` (`eslint`) | **PASS** (0 errors, 0 warnings) |
| **Vitest Suite (Unit + Integration + RLS)** | `npm.cmd run test` (`vitest v5.1.1`) | **PASS — 9/9 files, 51/51 tests** (25.25s) |
| — Mission 14.1 Integration & RLS Suite *(New)* | `tests/integration/tournament-removal-and-archive.test.ts` | **3/3 passed** (draft delete + concurrency double-delete + unrelated organizer/bank-manager RLS blocks; completed history & rankings preserved across archive/restore; safe participant/team removal, `min_roster_size` & scheduled-match locks, active cancel) |
| — Restricted-Role RLS Suite | `tests/integration/rls-restricted-role.test.ts` | **8/8 passed** |
| — Security, Zod 4 & Uzbek `O‘RQ-1184` Parity Suite | `tests/unit/security-and-validation.test.ts` | **15/15 passed** (100% RU/UZ key parity & zero legacy Uzbek digraphs) |
| **Dependency Security Audit** | `npm.cmd audit --omit=dev` & `npm.cmd audit` | **PASS — 0 vulnerabilities (prod & all)** |
| **Static Hallmark & Security Scan** | `dangerouslySetInnerHTML`, `transition-all`, `console.log(` in `src/` | **PASS — CLEAN (0 matches)** |
| **Production Build** | `npm.cmd run build` (`next build --webpack`) | **PASS** (58 routes compiled, 20/20 static) |
| **Playwright Chromium E2E Suite** | `npm.cmd run test:e2e` vs built `next start` (`127.0.0.1:3006`) | **PASS — 7/7 suites** (46.0s; includes new Test 7 covering RU/UZ password visibility toggle, keyboard activation, autofill, organizer 403 on user deactivation, draft deletion dialog, roster participant removal 6→5, team removal, archive/restore, and Super Admin `/admin` tournament controls) |

---

## 6. Remaining Limitations

- **No self-service logged-in password change page:** BSL currently handles password creation/updates via Invitation Acceptance (`/invite/[token]`) and Forgot/Reset Password (`/forgot-password` → `/reset-password/[token]`). All 7 existing password fields across login, registration, invite acceptance, password reset, and admin direct bank creation now include the accessible visibility toggle.
- **No bulk removal actions:** Removals are intentionally one-at-a-time with explicit `ConfirmDialog` review to minimize accidental administrative data changes during the pilot.
- **Production deployment remains unchanged:** Migration `0006` will apply automatically alongside `0001`–`0005` during `npm run db:migrate` when Mission 15 (production VPS deployment) is authorized.

---

## 7. Git Commit References

- **Mission 14.1 Code, Migration `0006` & Tests Commit:** `93670be` (`93670be9b5aa7c31e10ebd206d7b0d964568e9b4`)
- **Mission 14.1 Report & Checklist Sync Commit:** Immediately follows `93670be` on `main`.
