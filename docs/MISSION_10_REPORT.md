# Bank Sports League (BSL) — Mission 10 Report
## 2D Articulated Human Football Player Hero Animation, Typography & Smooth Bidirectional Transitions

- **Repository:** `D:\AI\Bank Sports League` (branch `main`)
- **Base Commit (Mission 9):** `2344276`
- **Date:** `2026-11-20`
- **Scope:** Homepage Hero 2D flat-vector human football player & curved ball flight animation (Homepage Hero ONLY), ~10% homepage hero heading reduction + `1.12` line-height + `latin-ext` (`Ş, Ç, Ö, Ğ`) glyph coverage, and consistent `230ms` (`180–300ms`) bidirectional hover-in/hover-out transitions without `transition: all`.

---

## 1. 2D Animated Human Football Player (Homepage Hero Only)

Implemented in `src/components/league/hero-football-scene.tsx` and `src/app/globals.css`, and mounted **exclusively** inside the Homepage Hero section (`src/app/page.tsx`):

- **Character Design (Flat-2D Vector Illustration — No 3D, No Stick Figures):**
  - Anatomically proportioned 2D human footballer rendered with filled, contoured SVG vector shapes in the dark-sports BSL palette (`--color-paper-2`, `--color-paper-3`, `--color-accent` `#E11D38`, `--color-subtle`, `--color-rule-strong`):
    - Head silhouette with short athletic hair cut and neck.
    - Torso in BSL `#10` football jersey with V-collar, crimson chest sash, shoulder trim, and waistband.
    - Articulated left balance arm and right counter-swing arm (jersey sleeves, forearms, hands).
    - Planted supporting left leg (shorts, knee, contoured calf sock with crimson turnover band, cleated football boot with soleplate studs).
    - Multi-joint articulated right kicking leg pivoting at the hip (`530px, 386px`) and knee (`535px, 440px`) with crimson side-striped shorts, contoured sock, and cleated striking boot.
- **8-Step Animation Sequence (Once Per Initial Page Load, `2.8s`):**
  1. Player stands poised in the center-left hero background (`opacity: 0.36`, `z-0`, `pointer-events-none`, `aria-hidden="true"`).
  2. Torso and balance arms counter-rotate as the player prepares to strike.
  3. Right kicking leg swings backward (`+34deg` hip extension, `+28deg` knee flexion wind-up), then whips forward naturally (`-20deg` hip flexion, `0deg` knee snap extension).
  4. At `42%` (`~1.16s`), the booted foot makes contact with the 2D flat-vector football (`(578, 536)`), triggering a subtle 2D crimson contact ring ripple.
  5. The 2D vector football launches across the hero background along a curved parabolic trajectory (`(578, 536)` → `(715, 310)` → `(848, 162)` → `(980, 108)` → `(1085, 104)`).
  6. During flight, the 2D pentagon-paneled football rotates `720deg`.
  7. Upon reaching `(1085, 104)` in the open upper-right hero stage above the Match Center card, the ball seamlessly transitions into a subtle, slowly rotating 2D background emblem (`36s linear infinite`).
  8. Following his follow-through pose (`-44deg`), the player lowers his leg into a balanced finish stance and gently fades to a subtle stationary silhouette (`opacity: 0.16`).
- **Reduced Motion & Mobile Safety:**
  - Under `@media (prefers-reduced-motion: reduce)`, all kick and flight animations are disabled (`animation: none !important`), placing the ball directly in its settled background position and keeping the player stationary.
  - Verified on both `1280×800` desktop and `390×844` mobile with zero horizontal overflow and full text readability.

---

## 2. Homepage Typography & Extended Latin (`Ş, Ç, Ö, Ğ`) Support

- **Preserved Font Pairing:** Kept `Tektur` (display), `Golos Text` (body), and `JetBrains Mono` (tabular numerals).
- **Extended Latin Subset (`src/app/layout.tsx`):** Added `"latin-ext"` to `subsets: ["latin", "latin-ext", "cyrillic"]` for `Tektur`, `Golos_Text`, and `JetBrains_Mono` so `Ş, Ç, Ö, Ğ` and all Uzbek/Turkic Latin glyphs render natively in the primary fonts.
- **Homepage Hero Heading (`src/app/page.tsx`):**
  - Reduced `h1` size by ~10% from `clamp(2.4rem, 4.6vw, 4.25rem)` (`68px` max) to `clamp(2.15rem, 4.1vw, 3.8rem)` (`60.8px` max).
  - Improved line-height from `1.04` to `1.12` (`leading-[1.12]`, `tracking-[-0.015em]`, `max-w-[18ch]`) for balanced multi-line rhythm in both Russian and Uzbek.

---

## 3. Smooth Bidirectional Button & Interactive Element Transitions (180–300ms)

- Updated motion tokens in `src/app/globals.css` to `--dur-micro: 200ms`, `--dur-short: 230ms`, `--dur-med: 270ms` (`cubic-bezier(0.16, 1, 0.3, 1)`).
- Added a base bidirectional transition rule in `src/app/globals.css` for `a, button, summary, input, select, textarea` explicitly listing `color, background-color, border-color, box-shadow, transform, opacity` over `230ms` so both hover-in and hover-out animate smoothly without ever using `transition: all`.
- Standardized all component transition utilities (`button.tsx`, `input.tsx`, `badge.tsx`, `dropdown-menu.tsx`, `tooltip.tsx`, `toast.tsx`, `header-client.tsx`, `dashboard-nav.tsx`, `match-row.tsx`, `organizer-console.tsx`, `page.tsx`, `banks/page.tsx`, `tournaments/page.tsx`, `tournaments/[id]/page.tsx`) to `220ms–230ms`.

---

## 4. Verification Results

| Check | Result |
| :--- | :--- |
| `npx @21st-dev/cli review` (26 UI/layout/league/auth files) | **PASS** (`0 errors, 0 warnings, 0 suggestions`) |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| `npm run lint` (`eslint`) | **PASS** (0 errors, 0 warnings) |
| `npm run test` (Vitest Unit + PostgreSQL Integration + Restricted-Role RLS) | **PASS** (`36/36` tests across 7 suites) |
| `npm run build` (`next build --webpack`) | **PASS** (56 routes compiled cleanly) |
| `npm run test:e2e` (Playwright Chrome E2E — 6 suites) | **PASS** (`6/6` in 35.5s, including Mission 10 hero 2D player/ball, `pointer-events: none`, `1` iteration count, `230ms` transition duration, non-`all` transition property, and `prefers-reduced-motion` checks) |
| Live 3-Frame Animation & Typography Audit (`verify-m10.mjs`) | **PASS** (`launch=(560,648) -> mid=(814,279) -> settled=(1068,216)`, H1 `60.8px` / `1.12` line-height, `ŞÇÖĞ` glyphs verified, 390px & 1280px screenshots inspected) |
| Static Security & `transition: all` Scan | **PASS** (`0` matches) |
