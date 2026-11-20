# Bank Sports League (BSL) — Design System & Visual Direction

> Authored under **Hallmark v2.0.0** (primary design authority), **Taste v2.5.1** (structured A/B evaluation & copy discipline), and **shadcn/ui** component standards.

## 1. Taste A/B Visual Direction Exploration

Before locking visual tokens, two distinct directions were evaluated against BSL's real audience (Uzbekistan banking executives, corporate team managers, tournament organizers, and football fans):

| Criterion | Direction A: Broadcast Matchday Editorial | Direction B: Architectural League Ledger |
| :--- | :--- | :--- |
| **Core Idea** | Authoritative night-stadium dark navy canvas (`#10151F`) with razor-sharp hairline matchday grids, high-contrast Tektur condensed athletic display headings, and disciplined crimson (`#E11D38`) signals strictly reserved for live match state, active controls, and primary CTAs. | High-density Swiss editorial ledger with monochrome slate surfaces, minimal hero height, and ticker-strip table chrome throughout. |
| **Sports-Brand Character** | High — immediately evokes official national league broadcast graphics without gimmicks, neon glows, or generic SaaS templates. | Moderate — very clear for spreadsheets, but lacks flagship sports championship presence on the homepage. |
| **Data Readability (360px–1920px)** | High — tabular `JetBrains Mono` scores, generous row heights (52–56px), clean horizontal-scroll/stacked mobile tables. | High — compact tabular density works well for standings and rankings. |
| **Banking Credibility** | High — restrained dark navy + crisp white/slate typography communicates institutional trust. | High — formal institutional feel. |
| **Hallmark Floor Compliance** | Full compliance — zero glows, zero glassmorphism, zero eyebrows, zero tracked-caps labels, zero nested cards. | Full compliance. |

### Selected Direction
**Direction A — Broadcast Matchday Editorial**, adopting Direction B's hairline-only table geometry (no boxed card wrappers around data tables) for standings, schedules, and bank rankings.

---

## 2. Brand Tokens (OKLCH + Prompt Palette Alignment)

Every color and font passes through `:root` tokens declared in `src/app/globals.css`. No literal hex colors appear inside component stylesheets.

| Role | CSS Token | Reference Hex | OKLCH Value | Usage & Contrast |
| :--- | :--- | :--- | :--- | :--- |
| Primary Background | `--color-paper` | `#10151F` | `oklch(19.6% 0.025 262)` | Root page canvas (anchor blue-slate hue `262`, never pure `#000`) |
| Secondary Surface | `--color-paper-2` | `#1A2433` | `oklch(25.8% 0.032 257)` | Elevated panels, nav surface, scoreboard containers (+6% L elevation) |
| Tertiary Surface | `--color-paper-3` | `#222F42` | `oklch(30.5% 0.036 257)` | Table hover rows, active tabs, input surfaces |
| Hairline Rule | `--color-rule` | — | `oklch(35.0% 0.028 257)` | 1px structural dividers & table row rules |
| Primary Accent | `--color-accent` | `#E11D38` | `oklch(57.8% 0.228 19.5)` | Primary CTA fill, active indicator bar, `LIVE` status signal (<5% viewport footprint) |
| Accent Hover | `--color-accent-hover` | `#C8142E` | `oklch(52.5% 0.220 19.5)` | Button hover state |
| Accent Ink | `--color-accent-ink` | `#FFFFFF` | `oklch(99.0% 0.002 257)` | Text over accent fill (contrast >= 4.7:1) |
| Primary Text | `--color-ink` | `#FFFFFF` | `oklch(98.2% 0.004 257)` | Headings & primary text (>16:1 on paper, >13:1 on paper-2) |
| Muted Text | `--color-muted` | `#CBD5E1` | `oklch(86.9% 0.018 253)` | Secondary labels, dates, descriptions (>11.5:1 on paper, >8.8:1 on paper-2) |
| Subtle Text | `--color-subtle` | `#94A3B8` | `oklch(70.5% 0.025 255)` | Captions, table column headers (>6.4:1 on paper) |
| Focus Ring | `--color-focus` | `#F43F5E` | `oklch(65.5% 0.215 19.5)` | Instant 2px `:focus-visible` ring (>= 4.5:1 against both paper levels) |
| Semantic Success | `--color-success` | `#10B981` | `oklch(69.6% 0.170 162)` | Approved, Verified, Win status (always paired with text label) |
| Semantic Warning | `--color-warning` | `#F59E0B` | `oklch(76.9% 0.188 70)` | Pending review, Draw, Postponed status |
| Semantic Danger | `--color-danger` | `#FB7185` | `oklch(71.2% 0.194 13)` | Rejected, Cancelled, Loss, Validation error |
| Semantic Info | `--color-info` | `#38BDF8` | `oklch(74.6% 0.160 232)` | Scheduled, Registration open |

---

## 3. Typography System (Cyrillic + Uzbek Latin)

Selected from Hallmark's approved non-banned, non-saturated typefaces with complete Russian Cyrillic and Uzbek Latin support:

1. **Display Face (`--font-display`):** `Tektur` (Google Fonts, weights `600`, `700`)
   - Used for `h1`, `h2`, wordmark, and tournament titles.
   - Tight display tracking (`-0.02em`), line-height `1.04`–`1.12`, `text-wrap: balance`, `overflow-wrap: break-word; min-width: 0`.
2. **Body & UI Face (`--font-body`):** `Golos Text` (Google Fonts, weights `400`, `500`, `600`, `700`)
   - Used for body copy (`16px` minimum, line-height `1.55`), navigation links, buttons, table headers, badges, and forms.
   - All labels, table headers, navigation links, and badges are **sentence case, untracked** (Hallmark Gate 67).
3. **Outlier Face (`--font-mono`):** `JetBrains Mono` (Google Fonts, weights `500`, `700`)
   - Strictly restricted to a single role: **tabular scores, standings figures, match times, and audit IDs** (`font-variant-numeric: tabular-nums`). Never used as decorative mono labels (Hallmark Gate 64).

---

## 4. Hallmark Floor & Craft Rules Enforced
- **Stamp:** First lines of `src/app/globals.css` declare the Hallmark v2.0.0 custom build stamp and pre-emit critique.
- **Zero Eyebrows (Gate 54):** Sections open with a crisp top hairline or structural layout shift, never small uppercase category tags above headings.
- **Zero Template Punctuation (Gate 63):** No `A · B · C` middle-dot metadata chains, no `→` arrows glued inside button text, no decorative pulsing dots.
- **Zero Nested Cards (Gate 4):** Maximum one containment layer; tables and match lists use horizontal hairlines directly on `--color-paper` or inside a single `--color-paper-2` surface.
- **Motion Discipline (Gates 10a, 15, 27, 62):** Explicit transitions (`transform`, `opacity`, `background-color`, `border-color`, `color`), zero `transition: all`, instant `:focus-visible`, full `@media (prefers-reduced-motion: reduce)` support, and zero scroll-hidden content traps.
- **Responsive Layout (Gates 34, 44b, 44d, 49, 50):**
  - `overflow-x: clip` on `html` and `body`; never `100vw`.
  - Container capped at `1360px` centered (`--container: 1360px`).
  - Hero headline, one concise lead sentence, primary/secondary actions, and live league scoreboard fit cleanly above the fold at `1280×800`.
  - Tables use sticky first-column or clean responsive horizontal scroll containers on `360px–430px` viewports with 44px minimum touch targets.
- **Honest Data Presentation (Gate 46a):** Zero fabricated bank logos, zero invented statistics or sponsors. Empty production states clearly explain league readiness and direct representatives to submit applications.
