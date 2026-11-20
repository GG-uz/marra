# Bank Sports League (BSL) — Project Agent Instructions

## Product Scope
- **Name:** Bank Sports League (BSL)
- **Tagline:** ONE LEAGUE. MANY BANKS. ONE CHAMPION.
- **Market:** Uzbekistan interbank sports competitions ONLY.
- **Pilot Sport:** Football (architecture extensible to Volleyball, Basketball, Table Tennis, Chess, Futsal).
- **Strict MVP Boundaries:** No university leagues, no public amateur marketplace, no mobile apps, no automated streaming, no online payments, no venue booking marketplace, no sponsor marketplace, no invented metrics or fake logos.

## Architecture & Tech Stack
- **Framework:** Next.js 16 App Router, React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui conventions.
- **Database:** PostgreSQL (normalized relational schema, 19 core entities + session table, UUID PKs, FK indexes, unique constraints, RLS SQL migrations in `supabase/migrations/`).
  - Production / Supabase / Uzbekistan-hosted PostgreSQL via `DATABASE_URL` (`pg`).
  - Local development & integration tests fall back to persistent embedded PostgreSQL (`@electric-sql/pglite`) stored at `.data/bsl-pg` unless `DATABASE_URL` is configured.
- **Validation:** `zod` on every API route and mutation boundary.
- **Security:** Server-side RBAC (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`, `GUEST`), bank-level tenant isolation, `scrypt` password hashing, HTTP-only DB-backed sessions, rate limiting on sensitive endpoints, CSRF origin validation, immutable `audit_logs`.
- **Time & Locale:** Store all timestamps in UTC (`timestamptz`); display local dates/times in `Asia/Tashkent`. Localization dictionaries for Russian (`ru`, default) and Uzbek Latin (`uz`) kept outside UI components in `src/i18n/`.

## Design System Invariants (Hallmark v2.0.0 + Taste 2.5.1 + shadcn/ui)
- Palette: `#10151F` primary background, `#1A2433` secondary surface, `#E11D38` crimson accent, `#FFFFFF` / tinted white ink, `#CBD5E1` muted ink — all defined via OKLCH CSS tokens in `src/app/globals.css`.
- Typography: `Tektur` (display), `Golos Text` (body/UI), `JetBrains Mono` (outlier: tabular scores, match codes, standings figures only).
- **Hallmark Floor (non-negotiable):**
  - First lines of `src/app/globals.css` must hold the Hallmark stamp and pre-emit critique.
  - Zero eyebrows above headings, zero tracked uppercase micro-labels, zero middle-dot-joined meta strings, zero arrows glued to link text, zero decorative pulsing dots.
  - Zero cards inside cards; zero `transition: all`; instant `:focus-visible`; `prefers-reduced-motion: reduce` fallback; `overflow-x: clip` on `html` and `body`; container capped and centered (`max-w-[1360px]`).
  - Zero invented statistics, testimonials, fake sponsors, or unlicensed bank logos.

## Verification Standards (ECC Verification Loop + Vercel React Best Practices)
- Every phase must pass: `npx tsc --noEmit`, `npm run lint`, `npm run test`, `npm run build`, security grep/review, and Playwright browser E2E + responsive verification.
- Never alter files outside `D:\AI\Bank Sports League`. Never touch `D:\AI\Backups`.
