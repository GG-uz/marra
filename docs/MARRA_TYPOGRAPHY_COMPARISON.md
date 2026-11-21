# MARRA — Mission 15.1: Professional Typography Comparison & Recommendation

**Date:** 2026-11-21  
**Project:** `D:\AI\Bank Sports League`  
**Website Baseline Commit:** `f2257a8` (MARRA v1.0 — **unmodified during this comparison stage**)  
**Status:** **Awaiting Project Owner Approval** — zero changes have been applied to `src/`, logo assets, colors, database, or production typography.

---

## 1. Side-by-Side Real Browser Comparisons

All screenshots below were rendered directly in **Google Chrome** against the live, unmodified MARRA homepage (`http://127.0.0.1:3006/`). Identical official MARRA logo, dark charcoal `#111827` / `#1A2433` surfaces, `#E10600` buttons, match center, layout, and text were preserved across all five candidates — only the display heading font (`--font-display`) and natural tracking changed.

### 1.1 Desktop `1280×800` — Russian (`MARRA — платформа спортивных соревнований`)
![MARRA Typography Comparison Desktop RU](screenshots/marra-m15-1/comparison-desktop-ru.png)

### 1.2 Desktop `1280×800` — Uzbek Law `O‘RQ-1184` (`MARRA — sport musobaqalari platformasi`)
![MARRA Typography Comparison Desktop UZ](screenshots/marra-m15-1/comparison-desktop-uz.png)

### 1.3 Desktop `1280×800` — Section Headings (`H2` & Card Hierarchy)
![MARRA Section Headings Comparison Desktop RU](screenshots/marra-m15-1/comparison-sections-ru.png)

### 1.4 Mobile `390×844` — Russian & Uzbek Side-by-Side
![MARRA Typography Comparison Mobile RU](screenshots/marra-m15-1/comparison-mobile-ru.png)

![MARRA Typography Comparison Mobile UZ](screenshots/marra-m15-1/comparison-mobile-uz.png)

### 1.5 Live Chrome Cyrillic & Uzbek (`O‘RQ-1184`) Glyph Specimen
![MARRA Cyrillic and Uzbek Glyph Specimen](screenshots/marra-m15-1/specimen-ru-uz-all5.png)

*(Full-resolution individual screenshots for every candidate × locale × viewport are also stored in `docs/screenshots/marra-m15-1/`.)*

---

## 2. Candidate Typefaces & Technical Details

Measured directly from Google Fonts WOFF2 responses (`latin` + `latin-ext` + `cyrillic` subsets) and computed DOM metrics in Google Chrome:

| # | Font Family | Category & Visual Tone | WOFF2 Payload (`latin` + `latin-ext` + `cyrillic`) | Variable Font | Native Cyrillic (`Ё Й Щ Ъ Ы Э Ю Я`) | Native Uzbek `O‘RQ-1184` (`Ö ö Ğ ğ Ş ş Ç ç '`) | Horizontal Overflow (`390px` & `1280px`) |
|---|---|---|---:|:---:|:---:|:---:|:---:|
| 1 | **Tektur** *(Current Baseline)* | Angular geometric display; esports / tech feel | `34.7 KB` | Yes | **PASS** | **PASS** | `0` (`false`) |
| 2 | **Manrope** *(Recommended)* | Modern geometric-humanist sans; executive corporate + crisp athletic poise | `52.8 KB` | Yes | **PASS** | **PASS** | `0` (`false`) |
| 3 | **Inter** | Neutral neo-grotesque UI sans; classic SaaS clarity | `148.5 KB` | Yes | **PASS** | **PASS** | `0` (`false`) |
| 4 | **Montserrat** | Wide geometric sans; bold & sporty, heavier horizontal width | `129.4 KB` | Yes | **PASS** | **PASS** | `0` (`false`) |
| 5 | **Golos Text** *(Current Body)* | Humanist Russian UI sans; unified single-family look | `77.3 KB` *(already loaded for body)* | Yes | **PASS** | **FAIL — missing breve on `Ğ` / `ğ`** *(see §6)* | `0` (`false`) |

---

## 3. RU / UZ (`O‘RQ-1184`) Typography & Glyph Audit

Every candidate was tested in Chrome against all Russian Cyrillic characters (`А–Я`, `а–я`, `Ё`, `Й`, `Щ`, `Ъ`, `Ы`, `Э`, `Ю`, `Я`) and all Uzbekistan Law `O‘RQ-1184` characters (`Ö`, `ö`, `Ğ`, `ğ`, `Ş`, `ş`, `Ç`, `ç`, and independent tutuq sign `'`):

- **Tektur:** All RU and UZ glyphs render natively with clear diacritics. Visually, its squared counters and short em-dash (`–`) lean toward gaming/esports rather than banking/insurance credibility.
- **Manrope:** All RU and UZ glyphs render natively with crisp, balanced diacritics (`Ö ö Ğ ğ Ş ş Ç ç '`) and refined Cyrillic proportions (`Д`, `Л`, `Ф`, `Ж`, `Щ`). Em-dash (`—`) is clean and proportionate.
- **Inter:** All RU and UZ glyphs render natively and legibly, with balanced diacritics. Very clean, though visually neutral/standard rather than distinctive.
- **Montserrat:** All RU and UZ glyphs render natively with crisp diacritics, though wide glyph advance widths inflate multi-word Russian headings.
- **Golos Text (Critical Issue Found):** Programmatic canvas pixel comparison and visual inspection of `specimen-ru-uz-all5.png` confirmed that **Google Fonts' `Golos Text` renders `Ğ` (`U+011E`) pixel-identical to `G` and `ğ` (`U+011F`) pixel-identical to `g` — the breve diacritic is missing**. Words such as `boğlaniş` visually appear as `boglaniş`. Because it cannot faithfully display Uzbek `O‘RQ-1184` text, **Golos Text cannot be selected as the heading font**, and this also surfaces a measurable readability/accuracy issue in the existing body font (see §6).

---

## 4. Desktop & Mobile Layout Wrapping Comparison

Real Chrome measurements on the unmodified MARRA homepage (`font-size: clamp(2.15rem, 4.1vw, 3.6rem)` → `52.48px` on `1280px`, `34.4px` on `390px`; `line-height: 1.12`):

| Candidate | Desktop RU H1 (`1280px`) | Desktop UZ H1 (`1280px`) | Mobile RU H1 (`390px`) | Mobile UZ H1 (`390px`) | Desktop H2 Section Row (`Рейтинг банков сезона`) |
|---|---|---|---|---|---|
| **1. Tektur** | 3 lines (`176px`) | 3 lines (`176px`) | 3 lines (`116px`) | 3 lines (`116px`) | Single line (clean) |
| **2. Manrope** | **3 lines (`176px`)** | **2 lines (`118px`)** | **3 lines (`116px`)** | **3 lines (`116px`)** | **Single line (clean)** |
| **3. Inter** | 3 lines (`176px`) | 2 lines (`118px`) | **4 lines (`154px`)** *(pushes Match-center down)* | 3 lines (`116px`) | Single line (clean) |
| **4. Montserrat** | 3 lines (`176px`) | 3 lines (`176px`) | **4 lines (`154px`)** *(pushes Match-center down)* | 3 lines (`116px`) | **Wraps to 2 lines** *(forces `"Смотреть все"` onto 2 lines)* |
| **5. Golos Text** | 3 lines (`176px`) | 3 lines (`176px`) | 3 lines (`116px`) | 3 lines (`116px`) | Single line (clean), but drops `Ğ`/`ğ` breve |

Key responsive takeaways:
- **Manrope** is the **only non-baseline candidate** that keeps **both** clean 3-line RU mobile wrapping (`116px`, keeping the Match-center visible above the bottom fold on `390×844`), clean 2-line UZ desktop balance (`118px`), single-line H2 section headers on desktop, AND 100% native Cyrillic + Uzbek `O‘RQ-1184` diacritics.
- **Montserrat** introduces visible desktop H2 wrapping in the 5-column `Рейтинг банков сезона` band (visible in bottom-right of panel 4 in `comparison-sections-ru.png`) and wraps RU H1 to 4 lines on mobile.
- **Inter** wraps RU H1 to 4 lines on mobile (`154px`), pushing the Match-center below the `390×844` viewport fold.

---

## 5. Recommended Option

### Primary Recommendation: **Manrope** (`weights: 600, 700, 800`, `-0.025em` display tracking)

**Why Manrope is the strongest choice for MARRA:**
1. **Visual Harmony with the Official MARRA Logo:** Manrope's semi-geometric structure and clean circular/angular terminals complement the geometric `M` and athletic runner silhouette without competing against the italic `MARRA` wordmark.
2. **Corporate Credibility + Modern Athletic Poise:** Used widely across European/international fintech, banking, and modern sports-tech products — immediately communicates institutional trust for banks, insurers, and corporate leagues while remaining energetic and contemporary (unlike Tektur's esports aesthetic or Inter's generic SaaS feel).
3. **100% Native Russian & Uzbek (`O‘RQ-1184`) Support:** Every Cyrillic character and every Uzbek diacritic (`Ö ö Ğ ğ Ş ş Ç ç '`) renders natively with clean optical balance.
4. **Superior Desktop & Mobile Proportions:** Preserves compact 3-line RU / 3-line UZ mobile hero height (`116px`) and crisp 2-line UZ / 3-line RU desktop hero framing with zero H2 wrapping regressions.
5. **Fastest Loading Variable Webfont Upgrade:** Only `52.8 KB` across `latin + latin-ext + cyrillic` — **2.5× lighter than Montserrat (`129.4 KB`)** and **2.8× lighter than Inter (`148.5 KB`)**. Because Manrope is a variable font, using `font-extrabold` (`800`) on the homepage H1 and `font-bold` (`700`) on H2/H3 adds **0 KB** extra download while preserving bold athletic presence next to the MARRA emblem.

---

## 6. Issues Found During Live Comparison

1. **Missing `Ğ` / `ğ` Breve in Current Body Font (`Golos Text`) — Important Discovery:**
   - Live browser pixel inspection proved that Google Fonts' `Golos Text` renders `Ğ` and `ğ` identically to plain `G` and `g` (the breve diacritic is missing).
   - This affects Uzbek body copy such as `boğlaniş`, `Ma'muriyat bilan boğlaniş`, `Ğolib`, `Mağlub`, `tasdiğini`, `notöğri`, and `Tuğilgan`.
   - **Recommended resolution if Manrope is approved:** Because **Manrope** is a single variable font (`400;500;600;700;800`, `52.8 KB` total) with full native Cyrillic and Uzbek `O‘RQ-1184` support, adopting **Manrope for BOTH headings (`700`/`800`) and body text (`400`/`500`/`600`)** would simultaneously:
     - Fix the missing `Ğ`/`ğ` breve across the entire Uzbek UI (headings + body + dashboards),
     - Eliminate `Tektur` (`34.7 KB`) AND `Golos Text` (`77.3 KB`), reducing total font weight from **`112.0 KB` → `52.8 KB` (−53%)**, and
     - Keep `JetBrains Mono` (`tabular-nums-mono`) strictly for match scores, standings, and timestamps.
   - Alternatively, if you prefer keeping `Golos Text` strictly unchanged for body/dashboards and updating only headings (`--font-display`), we can apply **Manrope for headings only**.
2. **Montserrat Width Overflow in 5-Column Section Header:** At `1280px`, Montserrat forces `Рейтинг банков сезона` + `Смотреть все` into a cramped 2-line wrap.
3. **Inter & Montserrat Mobile H1 Expansion:** Both wrap the Russian H1 onto 4 lines (`154px`) at `390px`, pushing the Match-center header below the fold.

---

## 7. Approval Options — Please Choose How to Proceed

No production typography changes have been made yet. Please confirm which option you want implemented:

1. **Option 1 (Strongly Recommended):** **Manrope** for headings (`H1` `800` ExtraBold, `H2`/`H3` `700` Bold, tight `-0.025em` tracking) **AND** replace `Golos Text` body with **Manrope** (`400`/`500`/`600`) — fixes the Uzbek `Ğ`/`ğ` missing breve in body text and cuts font payload by 53% (`52.8 KB` total; keeps `JetBrains Mono` for scores/tables).
2. **Option 2:** **Manrope** for headings only (`--font-display`: `700`/`800`), keeping existing `Golos Text` for body and dashboards.
3. **Option 3:** **Montserrat** for headings (`--font-display`, with adjusted responsive heading scale to prevent the desktop `Рейтинг банков сезона` and mobile 4-line wrap).
4. **Option 4:** **Inter** for headings (`--font-display`).
5. **Option 5:** Keep current **Tektur** unchanged.
