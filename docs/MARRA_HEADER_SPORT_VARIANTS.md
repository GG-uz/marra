# MARRA — Mission 15.3: Header Brand Refinement (`MARRA` + `SPORT`) Variant Comparison

**Date:** 2026-11-22  
**Project:** `D:\AI\Bank Sports League`  
**Website Baseline Commit:** `396d799` (comparison archived at `b7bc022`)  
**Status:** **APPROVED & IMPLEMENTED — Option 1 (Header/Navigation Only)** — verified via full TypeScript, ESLint, Vitest, Playwright E2E, `npm audit`, production build, and live Google Chrome responsive audit.

---

## 1. Objective & Brand Rule

Align the visible website header and hero brand presentation with the planned main domain **`marrasport.uz`** while keeping **MARRA** as the official primary brand:

- **Primary brand:** `MARRA` (official geometric `M` + running athlete + red finish-line ribbon + bold italic `MARRA` + red underline — **preserved 100% untouched**).
- **Supporting label:** `SPORT` (smaller, clean, uppercase, visually secondary — clearly subordinate to `MARRA`, matching the `marrasport.uz` domain logic without renaming the company to "MARRA SPORT").
- **Scope:** Main header brand block and homepage hero top brand lockup (plus optional footer brand lockup consistency if desired by the owner). All internal copy, dashboards, tables, authentication, and core MARRA image assets remain untouched.

---

## 2. Real Browser Comparison Screenshots

All previews below were rendered live in **Google Chrome** (`2×` device scale) against the actual built MARRA application (`http://127.0.0.1:3007/`), preserving identical dark charcoal surfaces (`#111827` / `#1A2433`), crimson accents (`#E10600`), Manrope typography, Match Center, and official MARRA PNG assets.

### 2.1 Full Desktop Header Bar (`1280px` · Russian)
![MARRA Header Comparison Desktop 1280px](screenshots/marra-m15-3/comparison-headers-desktop.png)

### 2.2 Brand Lockup Close-Up (`2×` Retina · Header Left Area)
![MARRA Brand Lockup Close-Up](screenshots/marra-m15-3/comparison-brand-closeup.png)

### 2.3 Full Homepage Above-the-Fold — Desktop `1280×760` (RU & UZ `O‘RQ-1184`)
![MARRA Desktop Homepage Comparison RU](screenshots/marra-m15-3/comparison-desktop-ru.png)

![MARRA Desktop Homepage Comparison UZ](screenshots/marra-m15-3/comparison-desktop-uz.png)

### 2.4 Mobile `390×844` Comparison (RU & UZ `O‘RQ-1184`)
![MARRA Mobile Homepage Comparison RU](screenshots/marra-m15-3/comparison-mobile-ru.png)

![MARRA Mobile Homepage Comparison UZ](screenshots/marra-m15-3/comparison-mobile-uz.png)

### 2.5 Tightest Authenticated Navbar Stress Test (`1024px` `lg:` · `SUPER_ADMIN` with 5 Nav Links)
![MARRA Admin 1024px Navbar Stress Test](screenshots/marra-m15-3/comparison-admin-1024.png)

*(Full-resolution individual PNGs for every option × viewport × locale and raw `metrics.json` are stored in `docs/screenshots/marra-m15-3/`.)*

---

## 3. Explanation of Each Option

### Option 1 — Stacked Centered Under MARRA (`SPORT` directly beneath the red underline)
- **Visual design:** Places uppercase `SPORT` (`Manrope` Bold `700`, `9.5px` desktop / `8.5px` mobile, `0.34em` letter-spacing with optical centering compensation, soft white `rgba(226,232,240,0.90)`) tightly centered directly beneath the official MARRA red underline.
- **Logo sizing:** Official MARRA header PNG scales cleanly to `42px` desktop / `38px` mobile (`62.8×42px` / `56.8×38px`, zero distortion) so the full vertical stack stays `62px` inside the existing `73px` header without enlarging the navbar. Hero logo remains full `80px` / `64px` with `12px` / `11px` `SPORT` centered underneath.
- **Strengths:**
  - **0 px extra horizontal width** — actually frees `+9px` horizontally relative to baseline.
  - Feels like a single cohesive athletic crest/emblem; looks especially unified in the hero and mobile header.
  - Simplest responsive CSS (no `1024px` nav spacing adjustments required).
- **Trade-offs:**
  - Reduces header logo height slightly (`48px → 42px`, −12.5%) to fit comfortably inside the `72px` header bar.
  - `9.5px` (`8.5px` mobile) `SPORT` text is crisp on Retina screens, slightly smaller on standard `1×` displays.

### Option 2 — Horizontal Split Beside MARRA (`MARRA | SPORT`) — **Recommended**
- **Visual design:** Preserves the **full existing official MARRA logo size (`48px` desktop `xl+`, `44px` mobile/`lg`)** and places a crisp `1px` hairline vertical divider (`rgba(203,213,225,0.28)`) followed by uppercase `SPORT` (`Manrope` Bold `700`, `11px` desktop / `10.5px` mobile, `0.18em`–`0.20em` tracking, `#CBD5E1`) to the right.
- **Hero lockup:** Official `80px`/`64px` MARRA logo + `44px`/`36px` vertical hairline divider + `13.5px`/`12px` tracked `SPORT` beside it.
- **Strengths:**
  - **Zero reduction in official MARRA logo presence** on standard desktop (`1280px+`) and mobile (`390px`) — keeps full `48px`/`44px` logo height and red underline breathing space.
  - **Directly reinforces `marrasport.uz`:** reads naturally left-to-right as **MARRA → SPORT**.
  - **Clear master-brand separation:** the architectural `1px` vertical hairline makes it immediately obvious that **MARRA** is the master brand and **SPORT** is a division/domain label, preserving clean brand architecture for future expansion.
  - **Highest legibility** on both `1×` corporate bank monitors and mobile phones (`11px` / `10.5px`).
- **Trade-offs:**
  - Adds `+66.4px` horizontal width at `1280px` (`138.2px` vs `71.8px` baseline).
  - Requires minor `lg:`-only (`1024px–1279px`) nav padding refinement (`px-1.5 text-[13px]`) so the worst-case 5-link `SUPER_ADMIN` navbar keeps a generous `39.2px` clearance with zero collision (verified in §2.5).

### Option 3 — Subtle Architectural Secondary Line Under Brand (`— SPORT`)
- **Visual design:** Official MARRA logo (`42px` desktop / `38px` mobile) aligned flush-left above a quiet secondary caption line: a micro crimson finish-line dash (`10px × 1.5px` `#E10600`) echoing the official logo's red accent, followed by muted cool-slate `SPORT` (`Manrope` SemiBold `600`, `9.5px` desktop / `8.5px` mobile, `0.28em` tracking, `#94A3B8`).
- **Hero lockup:** Official `80px`/`64px` MARRA logo above a `16px × 2px` `#E10600` dash + `12px`/`11px` `#94A3B8` `SPORT`.
- **Strengths:**
  - **0 px extra horizontal width** (`62.8px` desktop / `56.8px` mobile).
  - Most understated, executive-corporate presentation — `SPORT` reads distinctly as a subtle descriptor rather than part of the company name.
  - Subtle crimson dash ties back to MARRA's finish-line ribbon without overpowering the emblem.
- **Trade-offs:**
  - Reduces header logo height slightly (`48px → 42px`, −12.5%).
  - Intentionally quieter (`#94A3B8` at `9.5px`), so the `marrasport.uz` association is softer at a quick glance than Option 2.

---

## 4. Measured Responsive & Geometry Verification

Captured programmatically via `getBoundingClientRect()` in Google Chrome across public RU, public UZ, tightest `1024px` `SUPER_ADMIN`, and `390px` mobile viewports:

| Variant | Header Height (`1280px` / `390px`) | Logo Img (`1280px` / `390px`) | Brand Lockup Width (`1280px` / `390px`) | Aspect Distortion | `1024px` Super Admin Nav Clearance | `390px` Mobile Clearance | Nav Wrapping / Horizontal Overflow |
|---|---|---|---|---:|---:|---:|:---:|
| **Baseline (Current)** | `73px` / `73px` | `71.8×48px` / `65.8×44px` | `71.8px` / `65.8px` | `0.0001` | `33.4px` | `196.2px` | **0 / NO** |
| **Option 1 — Stacked Under** | `73px` / `73px` | `62.8×42px` / `56.8×38px` | `62.8px` / `56.8px` | `0.0001` | `42.4px` | `205.2px` | **0 / NO** |
| **Option 2 — Split Right (Rec.)** | `73px` / `73px` | `71.8×48px` / `65.8×44px` | `138.2px` / `127.0px` | `0.0001` | `39.2px` | `135.0px` | **0 / NO** |
| **Option 3 — Secondary Line** | `73px` / `73px` | `62.8×42px` / `56.8×38px` | `62.8px` / `56.8px` | `0.0001` | `42.4px` | `205.2px` | **0 / NO** |

All 24 measured viewport × locale × variant combinations recorded:
- **Zero horizontal overflow** (`scrollWidth === viewportW`)
- **Zero navigation link wrapping** (single-line nav even with 5 `SUPER_ADMIN` links at `1024px`)
- **Zero element overlap** (`trueClearance >= 39.2px` across all options)
- **Zero logo distortion** (`|renderedRatio - naturalRatio| <= 0.0002`)
- **Zero header height inflation** (`73px` across all options)

---

## 5. Recommendation

### Recommended Choice: **Option 2 — Horizontal Split (`MARRA | SPORT`)**

**Why Option 2 best achieves Mission 15.3's goal:**
1. **Unmistakable `marrasport.uz` mental link:** Visitors read **MARRA → SPORT** left-to-right in a single glance, directly mirroring `marrasport.uz`.
2. **Protects the official MARRA brand:** The official logo remains at **100% full current size** (`48px` desktop / `44px` mobile) with zero downsizing, and the crisp vertical hairline makes clear that **MARRA** is the master brand while **SPORT** is a supporting division/domain label.
3. **Superior legibility on real banking/corporate monitors:** At `11px` desktop / `10.5px` mobile in `#CBD5E1` (`Manrope` Bold), `SPORT` remains crisp on standard `1×` office monitors as well as mobile phones, while staying visually secondary to pure-white bold italic `MARRA`.

**Strong Runner-Up:** **Option 1 — Stacked Centered Under MARRA**, if you prefer a compact square emblem silhouette with zero extra horizontal width and want the brand lockup to feel like a single centered sports crest.

---

## 6. Implementation Notes (Ready Upon Owner Approval)

1. **Zero asset edits required:** The official `public/brand/marra-logo-dark*.png` files stay 100% untouched. The supporting `SPORT` lockup will be encapsulated cleanly via an optional prop on `MarraLogo` or a lightweight `<MarraBrandLockup />` wrapper in `src/components/brand/marra-logo.tsx`.
2. **Exact files touched after approval:**
   - `src/components/brand/marra-logo.tsx` (add clean optional `sublabel="SPORT"` lockup helper — default off so auth pages / other usages remain untouched unless requested)
   - `src/components/layout/header-client.tsx` (apply approved lockup in the main header brand link; if Option 2 is chosen, include the `lg:`-only `1024–1279px` spacing guard so 5-link `SUPER_ADMIN` nav keeps `39px+` clearance)
   - `src/app/page.tsx` (apply matching lockup to the homepage hero top brand block — or keep hero pure `MARRA` if preferred!)
   - `src/components/layout/site-footer.tsx` *(optional — only if owner wants footer consistency too)*
3. **Localization convention (`RU` / `UZ`):** Keeping `SPORT` in universal Latin uppercase across both `RU` and `UZ` matches Latin `MARRA`, Uzbekistan Uzbek (`SPORT`), and the domain `marrasport.uz`.
4. **Accessibility:** `<span aria-hidden="true">SPORT</span>` alongside the existing descriptive `aria-label` on the header home link (or clean accessible text `"MARRA SPORT"` on the header brand link without breaking existing screen-reader / Playwright link locators — will verify all existing E2E selectors pass cleanly).
5. **Post-approval verification suite:** TypeScript (`npm run typecheck`), ESLint (`npm run lint`), Vitest (`npm run test`), Playwright E2E (`npm run test:e2e`), production build (`npm run build`), `npm audit`, plus final desktop/mobile RU & UZ screenshots.

---

## 7. Owner Decision & Final Implementation (Completed)

**Owner Approval:** **Option 1 — Main Website Header / Navigation Only**

### 7.1 Final Implemented Specification
- **File modified (application UI):** `src/components/layout/header-client.tsx` (lines 125–147) — **only** the main site header brand lockup was updated.
- **Unchanged placements:** Homepage Hero (`src/app/page.tsx`), Site Footer (`src/components/layout/site-footer.tsx`), Login/Register/Invite/Password Recovery pages, dashboards, and all `public/brand/marra-*.png` artwork files remain **100% untouched**.
- **Lockup styling:**
  - Unmodified `<MarraLogo variant="full" theme="dark" size="header" />` rendered at `h-[38px] sm:h-[42px]` (`56.8×38px` mobile / `62.8×42px` desktop, exact aspect ratio preserved).
  - Universal Latin uppercase `SPORT` centered directly beneath the MARRA red underline (`font-sans` [Manrope], `font-bold` `700`, `text-[8.5px] sm:text-[9.5px]`, `tracking-[0.34em]` with `pl-[0.34em]` optical centering compensation, `text-muted-foreground/90`, `leading-none`, `aria-hidden="true"` preserving the existing accessible link label).
  - *CSS cascade note:* Uses `font-sans` (Manrope) rather than `.font-display` so Tailwind v4's unlayered `.font-display` heading rule (`letter-spacing: -0.02em; color: var(--color-ink)`) does not override `SPORT`'s `0.34em` letter-spacing or muted silver color. Verified visually at `2×` Retina and locked via an automated computed-style E2E assertion.

### 7.2 Final Production Screenshots (Real Next.js Production Build · Google Chrome `2×`)

#### Header Brand Lockup Close-Up (`1280px` · `2×` Retina)
![Final Implemented Header Close-Up](screenshots/marra-m15-3/final-header-closeup-1280.png)

#### Complete Responsive Verification Board (Desktop RU/UZ · `1024px` Super Admin · Mobile `390px` Closed/Open/UZ)
![Final Implemented Overview](screenshots/marra-m15-3/final-implemented-overview.png)

#### Footer Untouched Verification (`1280px`)
![Final Footer Unchanged](screenshots/marra-m15-3/final-footer-1280.png)

*(Full-resolution individual final screenshots and raw `final-metrics.json` are stored in `docs/screenshots/marra-m15-3/final-*`.)*

### 7.3 Complete Verification Results

| Check | Result | Measured Details |
|---|---|---|
| TypeScript (`npm run typecheck`) | **PASS** | `0` errors |
| ESLint (`npm run lint`) | **PASS** | `0` errors, `0` warnings |
| Vitest (`npm run test`) | **PASS** | **9/9 test files, 52/52 tests** (incl. restricted-role RLS 8/8 & recovery drills) |
| Playwright E2E (`npx playwright test`) | **PASS** | **8/8 tests** (`58.4s`) — includes new Option 1 assertions (`SPORT` centered beneath MARRA, `count === 1` header-only, RU & UZ Latin `SPORT`, Manrope font & `letterSpacing > 2px`) |
| Production Build (`npm run build`) | **PASS** | Clean build, `0` warnings |
| Security Audit (`npm audit` & `--omit=dev`) | **PASS** | `0` vulnerabilities |
| Responsive Geometry (`390 / 768 / 1024 / 1280 / 1920px`, RU & UZ) | **PASS** | Header `73px`, center offset `0.00px`, logo aspect distortion `<= 0.0002`, `0` horizontal overflow, `0` nav wrapping, `1024px` Super Admin clearance `42.4px`, `390px` mobile clearance `205.2px` |
