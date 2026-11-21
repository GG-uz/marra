# MARRA — Mission 15: Official Rebranding Report
## Bank Sports League → MARRA (v1.0)

**Date:** 2026-11-21  
**Project:** `D:\AI\Bank Sports League`  
**Base Commit (Mission 14.2):** `7e30796`  
**Verified Rebranding Code, Assets & Screenshots Commit:** `f032626`  
**Scope:** Faithful official visual and copy rebranding to **MARRA** using the user-supplied `MARRA_v1_brand_assets.zip` package. No rebuild, no deployment, no domain purchase, no password or user changes, no deletion of tournament history; `D:\AI\Backups` untouched.

---

## 1. All Updated Files

### Added Brand Assets (`public/brand/` & `src/app/`)
- `public/brand/marra-logo-dark.png` (`580×388`, 2× Retina dark-background full logo)
- `public/brand/marra-logo-dark-sm.png` (`290×194`, 2× Retina compact header/nav full logo)
- `public/brand/marra-logo-light.png` (`580×388`, transparent light-background full logo)
- `public/brand/marra-symbol-dark.png` (`256×146`, runner/M symbol mark for dark backgrounds)
- `public/brand/marra-symbol-light.png` (`256×146`, runner/M symbol mark for light backgrounds)
- `public/brand/marra-app-icon-512.png` (`512×512`, official dark charcoal rounded-square app icon)
- `public/brand/marra-favicon-64.png` (`64×64`, favicon)
- `public/brand/marra-favicon-32.png` (`32×32`, favicon)
- `public/brand/marra-og.png` (`1200×630`, Open Graph & Twitter card on `#111827` dark charcoal with `#ED031C` accent rule and centered official logo)
- `src/app/icon.png` (`64×64`, Next.js App Router PNG icon)
- `src/app/apple-icon.png` (`180×180`, Apple Touch icon)
- `src/app/favicon.ico` (multi-size `16×16`, `32×32`, `48×48` ICO)

### Removed Legacy Brand File
- `src/app/icon.svg` (removed legacy `BSL` text SVG icon)

### Added & Modified Application Files
- **New Component:** `src/components/brand/marra-logo.tsx` (aspect-preserving, zero-stretch `<MarraLogo />` component)
- **Layout, Styling & Global Branding:**
  - `src/app/layout.tsx` (MARRA title/template, description, icons, Open Graph, Twitter Card, localhost-safe `metadataBase`)
  - `src/app/globals.css` (aligned dark charcoal `#111827` & MARRA red `#E10600` accents while preserving WCAG AA contrast and `.bsl-*` technical classes)
  - `src/components/layout/header-client.tsx` (official MARRA logo in desktop & mobile header)
  - `src/components/layout/site-footer.tsx` (official MARRA logo and `"MARRA — Узбекистан"` / `"MARRA — Özbekiston"` footer)
- **Pages & Per-Route Metadata:**
  - `src/app/page.tsx` (MARRA hero logo centerpiece + updated copy)
  - `src/app/login/page.tsx`, `src/app/register/page.tsx`, `src/app/forgot-password/page.tsx`, `src/app/reset-password/[token]/page.tsx`, `src/app/invite/[token]/page.tsx` (official MARRA logo + localized page titles)
  - `src/app/tournaments/page.tsx`, `src/app/tournaments/[id]/page.tsx`, `src/app/banks/page.tsx`, `src/app/banks/[slug]/page.tsx`, `src/app/matches/[id]/page.tsx`, `src/app/rankings/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/dashboard/teams/page.tsx`, `src/app/dashboard/applications/page.tsx`, `src/app/organizer/page.tsx`, `src/app/admin/page.tsx` (per-route browser tab titles using `"%s — MARRA"`)
- **Localization & User-Facing Emails:**
  - `src/i18n/ru.ts` (Russian: `"MARRA — платформа спортивных соревнований"` and full UI strings)
  - `src/i18n/uz.ts` (Uzbek Law `O‘RQ-1184`: `"MARRA — sport musobaqalari platformasi"` and full UI strings)
  - `src/lib/mail/mailer.ts` (user-facing invitation and password reset email subjects, plaintext, HTML, and `#E10600` action buttons)
- **Domain Preparation Template (Planning Only):**
  - `deploy/.env.prod.example` (documented `marra.uz` as intended future domain with explicit caveat that registration/DNS verification is pending)
- **Tests & Visual Evidence:**
  - `tests/e2e/bsl-platform.spec.ts` (added MARRA logo load & aspect-ratio checks, OG/favicon HTTP 200 verification, and zero-old-BSL chrome assertions)
  - `tests/integration/onboarding-and-reset.test.ts` (verified MARRA email subjects and bodies)
  - `docs/screenshots/marra-m15/*.png` (10 verification screenshots)
  - `docs/MARRA_REBRANDING_REPORT.md` (this report)

---

## 2. Logo Assets Generated from the Supplied Artwork

All web assets were prepared faithfully from the user's supplied **`MARRA_v1_brand_assets.zip`** without altering geometry, proportions, athlete silhouette, finish ribbon, or italic `MARRA` lettering. Original brand colors (`#1C1E21` charcoal black, `#F6F8FB` dark-mode white, `#ED031C` finish ribbon red) were preserved verbatim.

| Asset | Dimensions | Size | Purpose |
|---|---:|---:|---|
| `public/brand/marra-logo-dark-sm.png` | `290×194` | `33.9 KB` | Header & mobile nav (2× Retina for `44px`–`48px` display height; exact `1160:777` aspect ratio) |
| `public/brand/marra-logo-dark.png` | `580×388` | `85.9 KB` | Homepage hero centerpiece, footer, and authentication pages (2× Retina; exact `1160:777` ratio) |
| `public/brand/marra-logo-light.png` | `580×388` | `74.5 KB` | Transparent light-background official lockup (for light embeds/docs) |
| `public/brand/marra-symbol-dark.png` | `256×146` | `24.9 KB` | Runner/M emblem only (dark background; exact `920:525` ratio) |
| `public/brand/marra-symbol-light.png` | `256×146` | `21.8 KB` | Runner/M emblem only (light background; exact `920:525` ratio) |
| `public/brand/marra-app-icon-512.png` | `512×512` | `71.1 KB` | App icon / manifest source |
| `public/brand/marra-favicon-64.png` & `src/app/icon.png` | `64×64` | `4.4 KB` | Browser PNG icon |
| `public/brand/marra-favicon-32.png` | `32×32` | `1.8 KB` | Standard 32px browser favicon |
| `src/app/apple-icon.png` | `180×180` | `17.8 KB` | iOS / Apple Touch icon |
| `src/app/favicon.ico` | `16, 32, 48` | `5.7 KB` | Multi-resolution legacy browser ICO |
| `public/brand/marra-og.png` | `1200×630` | `82.1 KB` | Open Graph / Twitter social preview card |

### SVG Decision (Honest Technical Note)
The supplied archive included auto-traced `marra-logo-dark.svg` and `marra-logo-light.svg` files with a `README.txt` caution noting they are automatically traced raster paths. Direct inspection confirmed jagged pixel-step polygon segments (`L441,603 L442,613...`). Per Mission 15 Requirement 2.5 (*"Create SVG assets only if they can accurately reproduce the source. Do not invent or approximate details"*), those auto-traced SVGs were intentionally **not** deployed in the production UI. Instead, Lanczos-downsampled high-DPI transparent PNGs from the official supplied PNGs provide exact, smooth, distortion-free reproduction at every display size.

---

## 3. Visual Verification & Screenshots

### 3.1 Dark & Light Backgrounds + Header & Favicon Scales
![MARRA dark/light background and favicon inspection](screenshots/marra-m15/marra-brand-dark-light-favicons.png)

### 3.2 Homepage Across Desktop, Tablet, Mobile & Wide Viewports
- **Desktop (`1280×800`, above the fold):**  
  ![MARRA Homepage 1280px](screenshots/marra-m15/homepage-1280.png)
- **Full Homepage (`1280px`, hero through footer):**  
  ![MARRA Full Homepage 1280px](screenshots/marra-m15/homepage-full-1280.png)
- **Mobile (`390×844`):**  
  ![MARRA Homepage 390px](screenshots/marra-m15/homepage-390.png)
- **Tablet (`768×1024`):**  
  ![MARRA Homepage 768px](screenshots/marra-m15/homepage-768.png)
- **Wide Desktop (`1920×1080`):**  
  ![MARRA Homepage 1920px](screenshots/marra-m15/homepage-1920.png)

### 3.3 Authentication & Role Dashboards
- **Login Page (`1280×800`, with MARRA logo, password toggle & Telegram support):**  
  ![MARRA Login 1280px](screenshots/marra-m15/login-1280.png)
- **Bank Manager Dashboard (`/dashboard`):**  
  ![MARRA Bank Manager Dashboard](screenshots/marra-m15/dashboard-bank-1280.png)
- **Tournament Organizer Console (`/organizer`):**  
  ![MARRA Organizer Console](screenshots/marra-m15/dashboard-organizer-1280.png)
- **Super Admin Panel (`/admin`):**  
  ![MARRA Super Admin Panel](screenshots/marra-m15/dashboard-admin-1280.png)

### Visual QA Bug Caught & Fixed During Verification
During the first Playwright run, the automated aspect-ratio assertion detected that inside `flex-col` parents (`align-items: stretch`), `<MarraLogo />` stretched its bounding box horizontally across the column width (`ratioDiff = 7.005`). Adding `self-start object-left` to `src/components/brand/marra-logo.tsx` eliminated the stretch completely (`ratioDiff < 0.05` across all placements). A second visual review of `homepage-1280.png` also caught repeated hero tagline text below the CTA buttons, which was refined to display `t.brand.market`.

---

## 4. Branding Changes Summary

- **Brand Name & Descriptions:**
  - Russian: `"MARRA — платформа спортивных соревнований"`
  - Uzbek (`O‘RQ-1184` Latin): `"MARRA — sport musobaqalari platformasi"`
- **Chrome & Navigation:** Replaced all `[BSL] Bank Sports League` badges in the header, mobile header, footer, login, registration, password recovery, and invitation pages with the official `<MarraLogo />`.
- **Palette Harmonization:** Anchored `--color-paper` to `#111827` (`oklch(21.0% 0.032 264.7)`) and `--color-accent` to `#E10600` (`oklch(56.5% 0.232 27.5)`, WCAG AA contrast `4.97:1` with white button text) to harmonize seamlessly with the logo's finish ribbon.
- **Browser Metadata, Open Graph & Icons:** Updated `<title>` default/template (`%s — MARRA`), per-route metadata titles, Open Graph (`og:title`, `og:site_name`, `og:image=/brand/marra-og.png`), Twitter summary large image card, `icon.png`, `apple-icon.png`, and multi-size `favicon.ico`.
- **Email Templates:** Updated invitation and password reset email subjects, plaintext bodies, HTML headings, default sender display name (`MARRA`), and CTA button color (`#E10600`).
- **Zero Visible Old BSL Chrome:** Verified automatically via Playwright and case-sensitive source audit that zero user-facing `"Bank Sports League"` or standalone `"BSL"` strings remain in application UI chrome, i18n dictionaries, or metadata.

---

## 5. Preserved Technical Identifiers & Historical Data

Strictly adhering to Mission 15 Requirement 4 (rebranding, not a rebuild), the following were **not modified**:
- **Database Schema & RLS:** All SQL tables, columns, migrations (`0001`–`0006`), PostgreSQL roles (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`, `GUEST`, `bsl_app`), and Row-Level Security policies remain unchanged.
- **Users & Auth:** Existing accounts, passwords, `bsl_session` HttpOnly cookies, CSRF checks, rate-limiting prefix (`bsl:rl:`), and password recovery flow remain unchanged.
- **Historical & Seeded Competition Data:** Existing tournament records, teams, players, matches, rankings, and audit logs remain intact (including historical seeded sample names such as `BSL Autumn Interbank Championship 2026` / `BSL Spring Football Cup 2026` in dev/demo seed data).
- **Environment & Infrastructure Identifiers:** `BSL_DEMO_MODE`, `BSL_PGLITE_DIR`, `BSL_UPLOAD_DIR`, `BSL_MAIL_SINK_DIR`, `BSL_STORAGE_DRIVER`, `BSL_RATE_LIMIT_BACKEND`, `.bsl-*` CSS utility classes, and server log prefixes (`[BSL ...]`) were intentionally preserved to avoid breaking existing deployments, scripts, or migrations.
- **Support Contact:** Configurable Telegram support link (`https://t.me/Xabibullayev_007`, link-only without displayed username) preserved across footer, auth pages, and dashboards.

---

## 6. Verification Suite Results

All verification checks were executed against the final code in commit `f032626`:

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (`0` errors) |
| ESLint | `npm run lint` (`eslint`) | **PASS** (`0` errors, `0` warnings) |
| Unit + Integration + RLS | `npm run test` (`vitest run`) | **PASS** — **9/9 files, 52/52 tests** (includes restricted-role RLS `8/8`, MARRA email template checks, Uzbek `O‘RQ-1184` parity & alphabet validation) |
| Dependency Audit | `npm audit --omit=dev` & `npm audit` | **PASS** — `0` vulnerabilities (prod & dev) |
| Production Build | `npm run build` (`next build --webpack`) | **PASS** (`0` warnings; serves `/icon.png`, `/apple-icon.png`, `/brand/*`) |
| Playwright E2E Suite | `npx playwright test --reporter=list` against built server on `127.0.0.1:3006` | **PASS** — **8/8 tests** (`58.9s`), covering logo load & aspect ratios (`< 0.05` diff), OG & favicon HTTP 200, zero-BSL UI chrome, RU/UZ switching, `390/768/1280/1920px` zero overflow, full tournament lifecycle, onboarding, password visibility, tournament archival/removal, Telegram support, and local password recovery |
| Visual Viewport Inspection | Direct image inspection of 10 screenshots | **PASS** (`390px`, `768px`, `1280px`, `1920px`, `/login`, `/dashboard`, `/organizer`, `/admin`, dark/light & favicon board) |

---

## 7. Remaining Issues & Honest Caveats

1. **Future Domain (`marra.uz`) Not Yet Registered or Configured:** `marra.uz` has NOT been purchased, legally cleared, or pointed via DNS. Localhost URLs (`http://127.0.0.1:3000`) remain active for local/demo use; `deploy/.env.prod.example` documents `marra.uz` strictly as a placeholder pending domain registration and DNS/SPF/DKIM/DMARC setup.
2. **Raster-Derived Logo Caveat for Print / Trademark Filing:** As noted in the supplied asset package `README.txt`, the current MARRA logo assets are raster-derived high-DPI PNGs rather than hand-crafted Bézier vectors. While crisp on all web and Retina screens, a professional designer should create a clean manual vector master (`.ai`/`.svg`) before trademark filing or large-format physical printing.
3. **External SMTP Not Configured Locally:** Password recovery and invitation emails are rebranded to MARRA and verified end-to-end via the local mail sink, but real delivery to external Gmail/Outlook inboxes still awaits production domain and SMTP credentials (unchanged from Mission 14.2).
4. **Historical Seed Sample Data:** Dev/demo seed scripts retain historical sample tournament titles (`BSL Spring Football Cup 2026`, `BSL Autumn Interbank Championship 2026`) and synthetic `@bsl-dev.example` / `@bsl-demo.example` addresses intentionally to preserve existing accounts, tests, and historical competition records per Mission 15 Requirement 4.

---

## 8. Git Commit Reference

- **MARRA v1.0 Implementation, Assets, Tests & Screenshots:** `f032626` (`feat(brand): official MARRA v1.0 rebranding with supplied logo assets, metadata, and localized UI`)
- **Mission 15 Final Report:** committed immediately following `f032626` on branch `main`.
