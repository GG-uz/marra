# Bank Sports League (BSL) — Mission 10 Report
## 2D Articulated Human Football Player Hero Animation, Typography, Smooth Bidirectional Transitions & Uzbek Localization (O‘RQ-1184)

- **Repository:** `D:\AI\Bank Sports League` (branch `main`)
- **Base Commit (Mission 9):** `2344276`
- **Date:** `2026-11-20`
- **Scope:**
  1. Homepage Hero 2D flat-vector human football player & curved ball flight animation (Homepage Hero ONLY)
  2. ~10% homepage hero heading reduction + `1.12` line-height + `latin-ext` (`Ö, ö, Ğ, ğ, Ş, ş, Ç, ç`) glyph coverage
  3. Consistent `230ms` (`180–300ms`) bidirectional hover-in/hover-out transitions without `transition: all`
  4. Full conversion of static Uzbek UI text to the updated Uzbek Latin alphabet under Uzbekistan Law **O‘RQ-1184** (dated October 21, 2026) with independent tutuq sign (`'`) preservation.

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

## 2. Homepage Typography & Extended Latin (`Ö, ö, Ğ, ğ, Ş, ş, Ç, ç`) Support

- **Preserved Font Pairing:** Kept `Tektur` (display), `Golos Text` (body), and `JetBrains Mono` (tabular numerals).
- **Extended Latin Subset (`src/app/layout.tsx`):** Added `"latin-ext"` to `subsets: ["latin", "latin-ext", "cyrillic"]` for `Tektur`, `Golos_Text`, and `JetBrains_Mono` so `Ö, ö, Ğ, ğ, Ş, ş, Ç, ç` render natively in the primary fonts.
- **Homepage Hero Heading (`src/app/page.tsx`):**
  - Reduced `h1` size by ~10% from `clamp(2.4rem, 4.6vw, 4.25rem)` (`68px` max) to `clamp(2.15rem, 4.1vw, 3.8rem)` (`60.8px` max).
  - Improved line-height from `1.04` to `1.12` (`leading-[1.12]`, `tracking-[-0.015em]`, `max-w-[18ch]`) for balanced multi-line rhythm in both Russian and Uzbek.

---

## 3. Smooth Bidirectional Button & Interactive Element Transitions (180–300ms)

- Updated motion tokens in `src/app/globals.css` to `--dur-micro: 200ms`, `--dur-short: 230ms`, `--dur-med: 270ms` (`cubic-bezier(0.16, 1, 0.3, 1)`).
- Added a base bidirectional transition rule in `src/app/globals.css` for `a, button, summary, input, select, textarea` explicitly listing `color, background-color, border-color, box-shadow, transform, opacity` over `230ms` so both hover-in and hover-out animate smoothly without ever using `transition: all`.
- Standardized all component transition utilities (`button.tsx`, `input.tsx`, `badge.tsx`, `dropdown-menu.tsx`, `tooltip.tsx`, `toast.tsx`, `header-client.tsx`, `dashboard-nav.tsx`, `match-row.tsx`, `organizer-console.tsx`, `page.tsx`, `banks/page.tsx`, `tournaments/page.tsx`, `tournaments/[id]/page.tsx`) to `220ms–230ms`.

---

## 4. Uzbek Localization Update (Uzbekistan Law O‘RQ-1184, October 21, 2026)

### 4.1 Alphabet Conversion Rules Applied

| Legacy Letter / Digraph | New Alphabet (Law O‘RQ-1184) | Representative UI Words Updated |
| :--- | :--- | :--- |
| `O‘` / `O'` / `o‘` / `o'` | **`Ö` / `ö`** | `Özbekiston`, `Öyin`, `Öyinçi`, `Öçiriş`, `Ö` (played), `Ötk` (goals against), `köp`, `böyiça`, `röyxatdan ötiş`, `töxtatilgan`, `sönggi`, `örin` |
| `G‘` / `G'` / `g‘` / `g'` | **`Ğ` / `ğ`** | `Ğ` (won), `Tuğilgan yil`, `notöğri`, `boğlanib`, `tasdiğini` |
| `Sh` / `sh` | **`Ş` / `ş`** | `Boş sahifa`, `Kiriş`, `Taşkilotçi`, `Şahar`, `F.I.Ş.`, `Toşkent`, `Iştirokçi`, `Işçi`, `topşiriş`, `tekşiruvda`, `şkala` |
| `Ch` / `ch` | **`Ç` / `ç`** | `Çiqiş`, `Çempionlik`, `Çorak final`, `oçko`, `öyinçi`, `uçun`, `barçasi`, `kartoçka`, `vaqtinça` |

### 4.2 Independent Tutuq Sign (`'`) Preservation
In accordance with Uzbek orthography under Law O‘RQ-1184, the independent glottal-stop / vowel-elongation tutuq sign (`'`) was strictly preserved in all words where it is not part of legacy `o'` or `g'`:
- `E'lon` (`common.tba`: `"E'lon qilinadi"`, `home.tournamentsEmpty`: `"Faol turnirlar taşkilotçi e'lon qilgaç paydo böladi."`)
- `ma'lumot` / `ma'lumotlar` / `ma'lumotlari` (`common.noData`: `"Hozirça ma'lumot yöq"`, `demoBanner.note`: `"Töqima banklar va sun'iy tarkiblar bilan ajratilgan mahalliy stend (işçi ma'lumotlar emas)."`, `tournamentsPage.overview`: `"Umumiy ma'lumot va reglament"`, `auth.bankSection`: `"Bank ma'lumotlari"`, `dashboard.playerUpdated`: `"Öyinçi ma'lumotlari yangilandi."`)
- `ma'muriyati` / `ma'muriyatiga` (`home.workflowSteps[0].body`: `"...Liga ma'muriyati..."`, `dashboard.suspendedBanner`: `"...BSL ma'muriyatiga..."`)
- `sun'iy` (`demoBanner.note`: `"Töqima banklar va sun'iy tarkiblar..."`)

### 4.3 Representative Before → After UI Strings Across All Audited Sections

| UI Area | Key / Location | Before | After (Law O‘RQ-1184) |
| :--- | :--- | :--- | :--- |
| **Brand & Hero** | `brand.tagline` | `"Bitta liga. Ko'p banklar. Bitta chempion."` | `"Bitta liga. Köp banklar. Bitta çempion."` |
| **Homepage Hero** | `home.heroTitle` | `"O'zbekiston banklararo sport ligasi"` | `"Özbekiston banklararo sport ligasi"` |
| **Homepage Hero** | `home.scoreboardTitle` | `"Liga o'yin markazi"` | `"Liga öyin markazi"` |
| **Skip Link** | `src/app/layout.tsx:58` | `"Asosiy tarkibga o'tish"` | `"Asosiy tarkibga ötiş"` |
| **Navigation** | `nav.home` / `login` / `logout` | `"Bosh sahifa"` / `"Kirish"` / `"Chiqish"` | `"Boş sahifa"` / `"Kiriş"` / `"Çiqiş"` |
| **Navigation** | `nav.register` / `organizer` | `"Bank arizasi topshirish"` / `"Tashkilotchi"` | `"Bank arizasi topşiriş"` / `"Taşkilotçi"` |
| **Common Actions** | `common.save` / `delete` / `viewAll` | `"Saqlash"` / `"O'chirish"` / `"Barchasini ko'rish"` | `"Saqlaş"` / `"Öçiriş"` / `"Barçasini köriş"` |
| **Common Status** | `common.noData` | `"Hozircha ma'lumot yo'q"` | `"Hozirça ma'lumot yöq"` |
| **Demo Banner** | `demoBanner.note` | `"To'qima banklar va sun'iy tarkiblar bilan ajratilgan mahalliy stend (ishchi ma'lumotlar emas)."` | `"Töqima banklar va sun'iy tarkiblar bilan ajratilgan mahalliy stend (işçi ma'lumotlar emas)."` |
| **Tooltips** | `tooltips.goalDifference` | `"Guruh bosqichidagi tasdiqlangan o'yinlarda urilgan va o'tkazib yuborilgan gollar farqi (U − O'tk)."` | `"Guruh bosqiçidagi tasdiqlangan öyinlarda urilgan va ötkazib yuborilgan gollar farqi (U − Ötk)."` |
| **Tournaments** | `tournamentsPage.standingsCols` | `played: "O'"`, `won: "G'"`, `ga: "O'tk"` | `played: "Ö"`, `won: "Ğ"`, `ga: "Ötk"` |
| **Match Stage** | `matchStage.QUARTERFINAL` / `THIRD_PLACE` | `"Chorak final"` / `"3-o'rin uchun o'yin"` | `"Çorak final"` / `"3-örin uçun öyin"` |
| **Rankings** | `rankingsPage.cols.titles` / `podiums` / `points` | `"Chempionlik"` / `"Sovrinli o'rinlar"` / `"Ochko"` | `"Çempionlik"` / `"Sovrinli örinlar"` / `"Oçko"` |
| **Auth & Login** | `auth.loginTitle` / `invalidCredentials` | `"Bank Sports League tizimiga kirish"` / `"Email yoki parol noto'g'ri."` | `"Bank Sports League tizimiga kiriş"` / `"Email yoki parol notöğri."` |
| **Registration** | `auth.registerTitle` / `city` / `applicantName` | `"Bankni tasdiqlash uchun ariza"` / `"Shahar"` / `"Vakil F.I.Sh."` | `"Bankni tasdiqlaş uçun ariza"` / `"Şahar"` / `"Vakil F.I.Ş."` |
| **Bank Dashboard** | `dashboard.playersLabel` / `birthYearLabel` | `"O'yinchilar"` / `"Tug'ilgan yil"` | `"Öyinçilar"` / `"Tuğilgan yil"` |
| **Organizer** | `organizer.completeTournament` | `"Turnirni rasman yakunlash va reyting berish"` | `"Turnirni rasman yakunlaş va reyting beriş"` |
| **Admin Panel** | `admin.usersSection` / `suspendBank` | `"Foydalanuvchilar va rollar"` / `"To'xtatish"` | `"Foydalanuvçilar va rollar"` / `"Töxtatiş"` |
| **Footer** | `src/components/layout/site-footer.tsx:80` | `"Bank Sports League — O'zbekiston"` | `"Bank Sports League — Özbekiston"` |

### 4.4 Files Changed for Uzbek Localization
1. `src/i18n/uz.ts` — Full Uzbek dictionary updated to Law O‘RQ-1184 alphabet while preserving tutuq signs (`'`) and IANA timezone `"Asia/Tashkent"`.
2. `src/app/layout.tsx` — Updated Uzbek skip-to-content accessibility label (`"Asosiy tarkibga ötiş"`).
3. `src/components/layout/site-footer.tsx` — Updated Uzbek copyright country label (`"Bank Sports League — Özbekiston"`).
4. `tests/unit/security-and-validation.test.ts` — Added `Uzbek Localization — Law O'RQ-1184 Alphabet & Tutuq Preservation` regression suite (3 tests verifying 1:1 `uz`/`ru` key parity, zero remaining `o'/g'/sh/ch` digraphs or non-Uzbek `İ/ı` characters, active presence of `Ö, ö, Ğ, ğ, Ş, ş, Ç, ç`, and preservation of `E'lon`, `ma'lumot`, `ma'muriyati`, `sun'iy`).
5. `tests/e2e/bsl-platform.spec.ts` — Updated and expanded E2E RU↔UZ language-switching assertions across `/`, `/register`, and `/rankings`.

### 4.5 Scope Boundaries & Untouched Strings
Per Requirement #5 (*"Do not alter Russian translations, programming identifiers, database records, URLs, slugs, email addresses, or user-provided names"*):
- Russian translations (`src/i18n/ru.ts`) remain 100% untouched.
- Programming identifiers, route slugs, email addresses, and IANA timezone identifier `Asia/Tashkent` remain untouched.
- Database seed records (`scripts/seed-dev.ts`, `scripts/seed-demo.ts`, `supabase/migrations/*`) containing dynamic user/bank/player/venue sample names remain untouched as database records.

---

## 5. Verification Results

| Check | Result |
| :--- | :--- |
| `npx @21st-dev/cli review` (26 UI/layout/league/auth files) | **PASS** (`0 errors, 0 warnings, 0 suggestions`) |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** (0 errors) |
| `npm run lint` (`eslint`) | **PASS** (0 errors, 0 warnings) |
| `npm run test` (Vitest Unit + PostgreSQL Integration + Restricted-Role RLS + Uzbek O‘RQ-1184 Localization Regression) | **PASS** (`39/39` tests across 7 suites) |
| `npm run build` (`next build --webpack`) | **PASS** (56 routes compiled cleanly) |
| `npm run test:e2e` (Playwright Chrome E2E — 6 suites) | **PASS** (`6/6`, including RU↔UZ switching with `Özbekiston`, `Bank arizasi topşiriş`, `Kiriş`, `Bank ma'lumotlari`, `Şahar`, `Vakil F.I.Ş.`, `Çempionlik`, `Sovrinli örinlar`, plus Mission 10 hero 2D player/ball & motion checks) |
| Live Browser Font & Locale Rendering Audit (`verify-uz-locale.mjs`) | **PASS** (`document.fonts.check` verified `Tektur` & `Golos Text` native glyph coverage for `Ö, ö, Ğ, ğ, Ş, ş, Ç, ç`; live screenshots of `/`, `/login`, `/register`, `/rankings`, `/tournaments` visually inspected with `0` console errors) |
| Static Security & `transition: all` Scan | **PASS** (`0` matches) |
