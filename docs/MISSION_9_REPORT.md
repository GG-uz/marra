# Bank Sports League (BSL) — Mission 9 Report
## Authentication Repair + Premium Interactive UI + 21st.dev

- **Repository:** `D:\AI\Bank Sports League` (branch `main`)
- **Base Commit (Mission 8):** `d8f17ca`
- **Date:** `2026-11-20`
- **Mission Scope:** Diagnose and permanently resolve the local demo login failure across all roles, integrate the official 21st.dev CLI/skills ecosystem transparently, and upgrade interactive buttons, navigation links, cards, tooltips, dropdowns, toasts, and motion across the application without altering core tournament logic or weakening database security.

---

## 1. Root Cause of Login Failure

By inspecting the user's running `npm.cmd run demo:start` process (`PID 34736` on `127.0.0.1:3000`) and tracing `POST /api/auth/login` → `Set-Cookie` → `LoginForm` → `getCurrentUser()`, four concrete root causes were identified:

1. **Primary Root Cause — `Secure` Cookie Attribute Forced Over Plain HTTP (`http://127.0.0.1:3000`):**
   - `npm run demo:start` launches `next start -p 3000 -H 127.0.0.1`, which always runs with `NODE_ENV=production` even though the local demo is served over plain `http://`.
   - `src/lib/auth/session.ts` (`buildSessionCookieOptions`), `src/app/api/auth/logout/route.ts`, and `src/app/api/locale/route.ts` hardcoded `secure: process.env.NODE_ENV === "production"`.
   - Live reproduction against the running server confirmed `POST /api/auth/login` emitted:
     `Set-Cookie: bsl_session=...; Path=/; Expires=...; Secure; HttpOnly; SameSite=lax`
   - Browsers enforcing strict `Secure` cookie rules over HTTP (including the system's default browser `AvastHTML`, Safari/WebKit, and any non-loopback HTTP access) reject or discard `Secure` cookies over `http://`. As a result, `/api/auth/login` returned `200 OK`, the browser dropped `bsl_session`, and navigating to `/admin`, `/organizer`, or `/dashboard` immediately redirected back to `/login` with no visible error.
2. **Secondary Root Cause — Next.js App Router Client Redirect Race (`router.push` + `router.refresh`):**
   - `src/components/auth/login-form.tsx` called `router.push(target); router.refresh();` immediately after `fetch("/api/auth/login")` without verifying that `/api/auth/me` observed the committed cookie, allowing stale RSC redirect cache entries to bounce the user back to `/login`.
3. **Tertiary Root Cause — Unlocalized / Misleading Error Feedback:**
   - `/api/auth/login` returned raw English errors (`"Invalid email or password"`, `"Validation failed"`), and `LoginForm` mapped network/JSON failures to `"Неверный email или пароль"` while displaying raw English validation strings when `noValidate` submitted invalid input.
4. **Fourth Root Cause — Fragile Demo Seeding Check in `start-demo.mjs`:**
   - `scripts/start-demo.mjs` previously skipped `seed-demo.ts` whenever the `.data/bsl-demo-pg` directory merely existed on disk (`!fs.existsSync(demoPgDir)`), even if the directory had been partially initialized without the 4 demo users.

---

## 2. Login Fix and Verification

Implemented in commit `6bf3cef`:

- **Protocol-Aware `Secure` Cookie Resolution (`src/lib/auth/session.ts`):**
  - Added `shouldUseSecureCookie(request?: Request)` and `buildClearedSessionCookieOptions(request?: Request)`.
  - Sets `Secure: true` **only** when the request arrives over HTTPS (`https:` URL protocol or `X-Forwarded-Proto: https` behind a TLS reverse proxy) and **never** sets `Secure` on plain `http://` local runs.
  - Applied across `/api/auth/login`, `/api/auth/logout`, `/api/auth/accept-invite`, and `/api/locale`.
- **Verified Session Commit & Full Navigation (`src/components/auth/login-form.tsx`):**
  - Trims email and validates input before submission.
  - Maps `400`, `401`, `403` (inactive/unavailable account checked only after password verification to prevent email enumeration), `429`, `>=500`, and network errors to localized Russian and Uzbek messages (`src/i18n/ru.ts`, `src/i18n/uz.ts`).
  - Calls `GET /api/auth/me` (`cache: "no-store"`, `credentials: "same-origin"`) right after login to confirm the browser stored `bsl_session` (showing `t.auth.sessionCookieBlocked` if blocked by browser privacy settings) before navigating via `window.location.assign(target)`.
- **Guaranteed Demo Account Verification on Every Startup (`scripts/seed-demo.ts`, `scripts/start-demo.mjs`):**
  - `start-demo.mjs` now executes `seed-demo.ts` on every launch, and `seed-demo.ts` verifies that all 4 demo accounts (`admin@bsl-demo.example`, `organizer@bsl-demo.example`, `manager.tcb@bsl-demo.example`, `manager.nib@bsl-demo.example`) exist and have `is_active = TRUE` (automatically rebuilding `.data/bsl-demo-pg` if incomplete).
- **Live Verification:**
  - Verified raw HTTP `Set-Cookie` on `http://127.0.0.1` carries `HttpOnly; SameSite=lax` and **no `Secure` flag**.
  - Verified unit test coverage in `tests/unit/security-and-validation.test.ts` for plain HTTP (`secure: false`), direct HTTPS (`secure: true`), and `X-Forwarded-Proto: https` (`secure: true`).
  - Verified end-to-end browser login → dashboard render → page reload session persistence → logout → re-login for `SUPER_ADMIN`, `ORGANIZER`, and both `BANK_MANAGER` accounts.

---

## 3. List of 21st.dev Tools, Skills & Components Integrated (Honest Record)

### A. Official 21st.dev CLI & Skills Installed and Executed
1. **Official 21st.dev Agent Skills (`npx @21st-dev/cli install-skill`):**
   - Installed globally and read `SKILL.md` files for:
     - `21st-cli-use` (`C:\Users\User\.claude\skills\21st-cli-use\SKILL.md`)
     - `21st-ui-build` (`C:\Users\User\.claude\skills\21st-ui-build\SKILL.md`)
     - `21st-ui-review` (`C:\Users\User\.claude\skills\21st-ui-review\SKILL.md`)
     - `21st-registry` (`C:\Users\User\.claude\skills\21st-registry\SKILL.md`)
     - `21st-design-sync`, `21st-ui-explore`, `21st-ai`, `21st-video`
2. **Project Design Context (`npx @21st-dev/cli init --design-context`):**
   - Generated and committed `.21st/design.json` and `.21st/DESIGN.md` indexing all BSL OKLCH color tokens, typography (`Tektur`, `Golos Text`, `JetBrains Mono`), spacing, radii, and installed UI primitives (`badge`, `button`, `confirm-dialog`, `dropdown-menu`, `empty-state`, `field`, `input`, `skeleton`, `table`, `toast`, `tooltip`).
3. **Deterministic 21st.dev UI Review (`npx @21st-dev/cli review`):**
   - Executed `npx @21st-dev/cli review src/components/ui src/components/layout src/components/league src/components/auth --json`.
   - Resolved all 5 initial findings reported by `21st review` (`interaction-disabled-pointer` in `button.tsx`, `motion-hover-scale` in `header-client.tsx`, and 3 `design-hardcoded-color` shadow literals in `button.tsx`, `dropdown-menu.tsx`, `tooltip.tsx`).
   - Final `21st review` result across 25 reviewed files: **`0 errors, 0 warnings, 0 suggestions`**.

### B. Honest Blocker Report for Remote 21st.dev Catalog Code Retrieval
- Running `npx @21st-dev/cli search` / `21st get` / `21st add` and fetching `https://21st.dev/r/<author>/<slug>` without a signed-in 21st.dev session or `TWENTYFIRST_TOKEN` API key returned:
  - CLI: `Not signed in. Run 21st login or set TWENTYFIRST_TOKEN.` (exit code `1`)
  - Registry HTTP endpoint: `403 {"error":"Authentication required","reason":"authentication_required"}`
- In accordance with project rules (*"If 21st.dev is unavailable because of API access, membership, or usage limits, report the blocker honestly. Do not claim the integration was completed"*), **no remote catalog component code is claimed to have been downloaded from `21st.dev/r/`**. Instead, all required interactive components were engineered locally following the installed `21st-ui-build` and `21st-ui-review` specifications, shadcn/ui patterns, and Hallmark/Taste rules, and verified with `npx @21st-dev/cli review`.

---

## 4. Skills Used

- **Official 21st.dev Skills (`21st-cli-use`, `21st-ui-build`, `21st-ui-review`, `21st-registry`)** — design context generation (`.21st/design.json`, `.21st/DESIGN.md`), token-first component construction, and deterministic `21st review` validation.
- **Hallmark v2.0.0** — preserved dark obsidian/navy palette (`#10151F`, `#1A2433`, `#E11D38`), OKLCH token discipline, instant `:focus-visible`, zero `transition: all`, `prefers-reduced-motion: reduce`, `1280×800` hero fold (Gate 44b), and `1920px` container cap (Gate 44d).
- **Taste v2.5.1** — clear category-first RU/UZ copy, verb+object CTAs, 44px mobile touch targets, non-decorative contextual tooltips, and visual inspection of before/after screenshots.
- **ECC Verification Loop** — 6-phase verification (`tsc`, `eslint`, `vitest`, `next build`, Playwright E2E, security scan, git diff review).
- **Vercel React Best Practices & Verification** — RSC parallel fetching, minimal client state, end-to-end browser → API → DB → cookie verification.
- **Supabase / PostgreSQL Best Practices v1.1.0 & shadcn/ui** — preserved restricted-role RLS (`bsl_app_runtime`, `NOSUPERUSER NOBYPASSRLS`) and accessible primitive composition.

---

## 5. Buttons and Interfaces Redesigned

1. **Premium Button System (`src/components/ui/button.tsx`):**
   - Variants: `primary` (`#E11D38` crimson with `--shadow-accent` elevation), `secondary` (`#1A2433` surface with `--shadow-surface` lift), `outline`, `ghost`, and `destructive` (plus `danger` alias).
   - Built-in `loading` prop with animated `Loader2` spinner and `aria-busy`.
   - 180ms `cubic-bezier(0.16, 1, 0.3, 1)` transitions, subtle `-1px` hover lift, tactile `scale(0.985)` active press, and `21st review`-clean disabled state (`disabled:cursor-not-allowed disabled:opacity-55` without blocking cursor feedback).
2. **Keyboard-Accessible Animated Dropdown Menu (`src/components/ui/dropdown-menu.tsx`):**
   - Integrated into `HeaderClient` (`src/components/layout/header-client.tsx`) as an authenticated Account & Workspace Quick-Switch menu (`ArrowDown`, `ArrowUp`, `Home`, `End`, `Escape`, outside-click close, rotating chevron, role/email header, and role-scoped links).
3. **Accessible Contextual Tooltips (`src/components/ui/tooltip.tsx`):**
   - Works with mouse hover, keyboard focus (`focus-visible`), touch/click open, and `Escape` dismissal (`role="tooltip"`, `aria-expanded`, `side="top" | "bottom"`).
   - Added to genuinely technical domain terms in RU & UZ:
     - **Season Ranking Points** (`/rankings` table header & `/banks/[slug]` points panel)
     - **Goal Difference (`РМ` / `TF`)** (`StandingsTable`)
     - **Group Qualification Criteria (`Выходят топ-N`)** (`StandingsTable`)
     - **Tournament Status** (`/tournaments/[id]` header)
4. **Animated Live Broadcast Badge (`src/components/ui/badge.tsx`):**
   - Added `.bsl-live-dot` pulsing broadcast indicator to `variant="live"` badges (`В эфире` / `Jonli (LIVE)`).
5. **Segmented Dashboard Tabs (`src/components/dashboard/dashboard-nav.tsx`):**
   - Upgraded Bank Manager navigation into a segmented control with icons (`Building2`, `Users`, `ClipboardList`), crimson active pill elevation, and `aria-current="page"`.
6. **Animated Toast Notifications (`src/components/ui/toast.tsx`) & Skeletons (`src/components/ui/skeleton.tsx`, `src/app/loading.tsx`):**
   - Added dismissible `ToastBanner` (`role="alert"` / `role="status"`) across `LoginForm`, `TeamsPanel`, `ApplicationsPanel`, and `AdminConsole`.
   - Added shimmer `Skeleton` and global `src/app/loading.tsx` route skeleton.
7. **Refined Form Inputs (`src/components/ui/input.tsx`) & Modal (`src/components/ui/confirm-dialog.tsx`):**
   - Smooth hover/focus surface & border transitions on `Input`, `Select`, `Textarea`, and `bsl-backdrop-in` + `bsl-dialog-in` scale entrance on `ConfirmDialog`.

---

## 6. Hover and Animation Improvements

Defined in `src/app/globals.css` with strict `@media (prefers-reduced-motion: reduce)` overrides:

- **Navigation links (`.bsl-nav-link`):** animated 2px crimson bottom indicator (`scaleX(0) -> scaleX(1)`) on hover and anchored on `[aria-current="page"]` with zero layout shift.
- **Bank & Tournament cards (`.bsl-card-interactive`):** `-2px` vertical lift, border brightening (`--color-rule-strong`), surface shift (`--color-paper-3`), `--shadow-surface` elevation, emblem lift, and directional `ArrowUpRight` translation (`group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary`).
- **Tables & Match rows (`.bsl-row-interactive`):** smooth row background highlight without horizontal/vertical movement, preserving `tabular-nums` alignment.
- **Table header stacking (`.DataTh`):** `[&:has([role=tooltip])]:z-30` ensures open header tooltips always stack cleanly above `<tbody>` cells.

---

## 7. Before / After Screenshots Inspected

Captured and visually inspected across `1280×800` and `390×844`:

- **Before (Phase 1 baseline):** `scratch/m9-before/before-home-1280.png`, `before-banks-1280.png`, `before-tournaments-1280.png`, `before-rankings-1280.png`, `before-login-1280.png`, `before-home-390.png`.
- **After (Phase 7 verified):**
  - `scratch/m9-after/after-home-1280.png` & `after-home-390.png` — primary CTA directional arrow, pulsing `LIVE` dot in Match Center, interactive tournament & bank cards.
  - `scratch/m9-after/after-banks-1280.png` & `after-tournaments-1280.png` — active nav crimson underline indicator + `ArrowUpRight` card hover affordances.
  - `scratch/m9-after/after-spring-cup-tooltip-1280.png` & `after-rankings-tooltip-1280.png` — unclipped, solid contextual tooltips explaining Qualification Criteria and Season Ranking Points.
  - `scratch/m9-after/after-login-toast-1280.png` — dismissible localized `ToastBanner` alert on invalid credentials.
  - `scratch/m9-after/after-admin-dropdown-1280.png` — open Account `DropdownMenu` in Super Admin header at `1280px` with balanced spacing and zero overlap.
  - `scratch/m9-after/after-dashboard-teams-1280.png` — segmented `DashboardNav` control with icons and active crimson pill.

---

## 8. Automated Test Results

| Verification Gate | Command | Result |
| :--- | :--- | :--- |
| TypeScript (`tsc --noEmit`) | `npm run typecheck` | **PASS** (0 errors) |
| ESLint (`next/core-web-vitals` + TS) | `npm run lint` | **PASS** (0 errors, 0 warnings) |
| Official 21st.dev Deterministic UI Review | `npx @21st-dev/cli review src/components/... --json` | **PASS** (25 files reviewed: `0 errors, 0 warnings, 0 suggestions`) |
| Unit + PostgreSQL Integration + Restricted-Role RLS | `npm run test` (`vitest run`) | **PASS** (`36/36` tests across 7 suites, including `shouldUseSecureCookie` HTTP/HTTPS/Proxy tests & `8/8` restricted-role `bsl_app_runtime` RLS tests) |
| Production Build | `npm run build` (`next build --webpack`) | **PASS** (56 routes + `loading.tsx` compiled cleanly) |
| Playwright Chrome E2E Suite | `npm run test:e2e` | **PASS** (`6/6` suites in 36.3s — includes new Test 6 covering multi-role login, failed login toast, protected routes, dropdown keyboard nav, tooltips, modal Escape, and `prefers-reduced-motion`) |
| Responsive Multi-Viewport Audit (`390px`, `768px`, `1280px`, `1920px`) | `verify-m9-after.mjs` against isolated demo | **PASS** (0 console errors, 0 page errors, 0 horizontal overflows) |
| ECC Phase 5 Static Security Scan | `sk-`, `api_key`, `dangerouslySetInnerHTML`, `transition-all`, `console.log` in `src/` | **PASS** (`0` matches) |

---

## 9. Remaining Issues

- **Codebase / Local Demo:** **None.** Note: if a terminal still has an older `npm.cmd run demo:start` process running from before Mission 9, stop it (`Ctrl+C`) and re-run `npm.cmd run demo:start` so it serves the updated `.next` production build.
- **21st.dev Remote Catalog Authentication (Optional Enhancement):** If you wish to pull remote community components via `21st search` / `21st add` in the future, run `npx @21st-dev/cli login` or set `TWENTYFIRST_TOKEN` from `https://21st.dev/mcp`.
- **Controlled Pilot / Production Prerequisites:** Unchanged from Missions 7–8 (requires external Uzbekistan VPS & PostgreSQL 16 provisioning, HTTPS TLS, SMTP credentials, backup drill, and ZRU-547 legal sign-off before onboarding real employee PII).

---

## 10. Git Commit References

- `6bf3cef` — `fix(auth): honor request protocol for Secure cookies, verify session commit on login, localize auth errors, and auto-verify demo accounts`
- `5df165f` — `feat(ui): upgrade interactive buttons, nav indicator, hover cards, tooltips, dropdown menu, toasts, motion system, and E2E suite`
