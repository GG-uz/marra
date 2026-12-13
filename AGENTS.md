# MARRA — Project Agent Instructions

## Product Scope & Official Brand Identity
- **Official Domain:** **`https://marraapp.uz`** (final). The name MARRA means "finish line". Remove any remnants of old names (`Bank Sports League`, `BSL`, `mara.uz`, `marrasport.uz`) from user-visible text; internal technical identifiers (`bsl_session` cookie, `bsl_app` DB roles, `BSL_*` env vars, `bsl-*` CSS classes, `.data/bsl-pg`, applied migrations) stay as-is because renaming them breaks sessions, DB grants, and deployments.
- **Official Brand Name:** **MARRA** — one competition ecosystem (sports + academic olympiads, single M-rating) for organizations in Uzbekistan, in three divisions:
  - **UNIVERSITY — active.** The live league and the current focus: used to test the whole platform end to end with real users and real data, then to demo it to banks. Rated on **sports only for now** (owner, Dec 2026: olympiads for universities come later); only schools are 50/50.
  - **CORPORATE — active (turnkey, by application).** Banks and large businesses (popular Uzbek corporations of the Evos / Safia kind). Banks are the first paying customers MARRA is built to sell to.
  - **SCHOOL — active (owner started the phase, Dec 2026; migration `0014`).** Own division and rating (50/50 sport + olympiads; the only 50/50 division). Pupil rules: store **only full name + class** (`players.school_class`) — no birth year, HEMIS, documents or contacts; the school manager must tick the parents'-consent confirmation for every pupil (`guardian_consent_confirmed_at/by`); match photos are **off by default** and allowed only when the school opts in from its profile (`organizations.match_photos_consent_at`) — any non-consenting school in a match blocks uploads and hides its photos. Never add more pupil fields without the owner.
- **Honesty on the site:** Never claim a division or feature works if it is not implemented; no invented statistics, partners, or testimonials.
- **Pilot Sport:** Football (architecture extensible to Volleyball, Basketball, Table Tennis, Chess, Futsal).
- **Strict Scope Boundaries:** No unrequested redesigns, no online payments/billing, no automated video streaming, no venue booking marketplace, no sponsor marketplace, no invented statistics, testimonials, fake sponsors, or unlicensed real bank logos.

## Locked Visual Design System (Do Not Redesign Without Explicit Owner Approval)
- **Official Logo Artwork:** Preserve `public/brand/marra-*.png`, `src/app/icon.png`, `src/app/apple-icon.png`, and `src/app/favicon.ico` **100% unmodified** — never redraw, reinterpret, distort, or regenerate the official MARRA geometric `M` + running athlete + red finish-line ribbon + bold italic `MARRA` + red underline.
- **Current Header Lockup (Mission 15.3 Option 1 — Provisional):** The small universal Latin uppercase `SPORT` subtitle (`font-sans` [Manrope], `font-bold`, `text-[8.5px] sm:text-[9.5px]`, `tracking-[0.34em]`, `text-muted-foreground/90`) centered directly beneath the MARRA header logo's red underline in `src/components/layout/header-client.tsx` is **provisional** (originally added for a planned `marrasport.uz` domain; the final official domain is **`marraapp.uz`**, so the subtitle's original reason no longer applies — it is not a permanent brand-name change). **Preserve its current appearance** unless the project owner explicitly asks to revise or remove it. Keep Homepage Hero, Footer, auth pages, and dashboards pure `MARRA` (without `SPORT`).
- **Approved Color Palette (Dark / Crimson / White):**
  - Primary background: `#111827` (`--color-paper`)
  - Secondary surface: `#1A2433` (`--color-paper-2`)
  - Raised surface: `--color-paper-3`
  - Brand accent: `#E10600` (`--color-accent`)
  - Primary ink: `#FFFFFF` (`--color-ink`)
  - Muted ink: `#CBD5E1` (`--color-muted`)
  - All colors are defined via OKLCH CSS tokens in `src/app/globals.css`. Preserve this palette across all new UI and UX work.
  - **Light theme (owner-approved, Dec 2026):** `:root[data-theme="light"]` overrides the same token names (warm off-white paper, white layered surfaces, navy ink, same `#E10600` accent). Theme is chosen by the `marra_theme` cookie (`dark` default), read on the server in `layout.tsx` (no flash); the only toggle is the Sun/Moon icon next to RU/UZ. Every new UI must look right in BOTH themes.
  - **Homepage direction (owner-approved, Dec 2026):** broadcast-style hero — one concrete headline, three unboxed numbers, the featured match as a scoreboard card, "finish line" CSS backdrop (`hero-backdrop.tsx`). Keep it minimalist: no extra words, buttons or badges (tournament cards show only division + tier, plus "unrated" when applicable).
- **Approved Typography (Mission 15.2 — Full Manrope + JetBrains Mono):**
  - **Manrope** (`400`, `500`, `600`, `700`, `800`, `latin` + `latin-ext` + `cyrillic`): used across all headings (`H1: 800`, `H2/H3: 700`), navigation, footer, body copy (`400`/`500`), forms, buttons (`600`), and dashboards.
  - **JetBrains Mono** (`tabular-nums-mono`): strictly for match scores, standings figures, match codes, and timestamps.
  - **Never** reintroduce `Tektur` or `Golos Text` (`Golos Text` drops the Uzbek `Ğ`/`ğ` breve diacritic).
- **UI Quality Floor:**
  - Preserve dark, restrained, executive corporate-sports restraint: zero cards inside cards, zero `transition: all`, visible `:focus-visible` outlines, `prefers-reduced-motion: reduce` support, `overflow-x: clip` on `html`/`body`, container capped and centered (`max-w-[1360px]`), zero horizontal overflow down to `390px` mobile.
  - **Never redesign the website, change approved colors, swap fonts, or modify the approved logo/header unless explicitly instructed by the project owner.** Project-level design skills (`.agents/skills/frontend-design`) must refine UX, hierarchy, clarity, and interaction craft strictly *within* these MARRA brand tokens.

## Architecture & Tech Stack
- **Framework:** Next.js 16 App Router (`next build --webpack`), React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui conventions.
- **Database:** PostgreSQL (normalized relational schema, UUID PKs, FK indexes, unique constraints, SQL migrations in `supabase/migrations/0001`–`0006`).
  - External PostgreSQL (Neon / Uzbekistan PostgreSQL 16+) via `DATABASE_URL` (`pg` with `@vercel/functions` `attachDatabasePool` on Vercel Fluid Compute; PgBouncer-compatible `query_timeout`, least-privilege `bsl_app` role with `NOSUPERUSER NOBYPASSRLS`).
  - Local development & tests fall back to persistent embedded PostgreSQL (`@electric-sql/pglite`) at `.data/bsl-pg` when `DATABASE_URL` is unset (disabled on Vercel).
- **Object Storage:** Pluggable `LogoStorageAdapter` (`local`, `s3`, `vercel-blob` private store streamed via `/api/uploads/banks/[filename]`).
- **Validation & Security:** `zod` on every API route and mutation boundary; server-side RBAC (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`, `GUEST`); bank-level tenant isolation enforced in app logic + PostgreSQL RLS (`bsl_app_runtime`); `scrypt` password hashing; HTTP-only DB-backed `bsl_session` cookies (`Secure` on HTTPS); rate limiting; CSRF same-origin validation; immutable append-only `audit_logs`.
- **Time & Localization:** Store all timestamps in UTC (`timestamptz`); display local dates/times in `Asia/Tashkent` (UTC+5). Maintain full **Russian (`ru`, default)** and **Uzbek Latin (`uz`, Uzbekistan Law `O‘RQ-1184`: `Ö ö Ğ ğ Ş ş Ç ç` + `'`)** dictionaries in `src/i18n/` outside UI components. Keep brand name `MARRA` and header sublabel `SPORT` in universal Latin across both RU and UZ.

## Project-Level Agent Skills (`.agents/skills/`)
- **`frontend-design`** (Anthropic official): Use for UX improvement, layout clarity, hierarchy, forms, empty states, and micro-interactions — strictly bounded by the locked MARRA brand, palette, logo, header, and Manrope typography above.
- **`agent-browser`** (Vercel Labs official): Use for fast interactive browser inspection, accessibility-tree snapshots (`@eN`), responsive checks, and QA against localhost or protected Vercel previews (keep isolated in headless mode; never attach to personal Chrome profiles with real credentials).

## Verification & Safety Standards
- Every code/UI change must pass: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npm audit`, and browser verification (Playwright E2E + responsive RU/UZ checks across `390px`, `768px`, `1024px`, `1280px`, `1920px`).
- Never alter files outside `D:\AI\Bank Sports League`.
- **Never touch `D:\AI\Backups`.**
- Never commit secrets, `.env.local`, or real user data. Never deploy or purchase domains/paid services without explicit owner approval.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
