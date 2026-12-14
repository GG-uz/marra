# MARRA — Partner setup guide (for you AND your Claude)

> **To the partner:** open Claude Code in this repo folder and say:
> "Read docs/PARTNER-SETUP.md, AGENTS.md and PLAN.md, then help me set up."
> Your Claude will follow this file. It is written in plain English on purpose.

---

## 1. What MARRA is (simple version)

MARRA ("finish line") is a website, **https://marraapp.uz**, where organizations in Uzbekistan play
sports against each other and get one shared score called the **M-rating**.

There are three groups ("divisions"):

| Division | Status | Simple meaning |
|---|---|---|
| **University** | live, main focus | Universities play football. Rated on sport only. |
| **Corporate** | live, by application | Banks and big companies. Banks are the first paying customers we want. |
| **School** | live | Pupils. Very strict privacy: only full name + class, parents' consent required. |

How the business is meant to make money:
1. Run real university matches first (real data, real users).
2. Show that to the banks that founded those universities.
3. Banks sponsor the university league and/or pay for corporate tournaments.
No online payments on the site. No fake numbers, partners or reviews — ever.

## 2. Tech in one breath

Next.js 16 (App Router, `next build --webpack`) · React 19 · TypeScript strict · Tailwind v4 · zod ·
PostgreSQL (Neon in production, embedded PGlite at `.data/bsl-pg` locally when `DATABASE_URL` is unset) ·
Vercel hosting · Russian (default) + Uzbek Latin texts in `src/i18n/`.

Read these before writing code: `AGENTS.md` (rules — mandatory), `PLAN.md` (the roadmap, in Russian),
`docs/ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md`, `docs/DESIGN_SYSTEM.md`.

## 3. Golden rules (Claude, obey these)

1. **Push to `main` = deploy to production. The partner NEVER pushes to `main` — not even docs.**
   Workflow for every change (code, plans, texts):
   ```
   git checkout main && git pull
   git checkout -b <type>/<short-name>      # e.g. docs/mobile-app-idea, fix/manager-login
   ... work, commit ...
   git push -u origin <type>/<short-name>
   gh pr create --base main                 # or open a Pull Request on GitHub
   ```
   **Only exception:** branch `team-sync` (the shared channel, section 9) may be pushed directly.
   The owner reviews the Pull Request and decides what goes to production. One topic per branch.
   Claude: if you are on `main`, create a branch before the first commit. Never `git push origin main`,
   never force-push, never merge PRs yourself.
   (Dec 15 the partner's Claude pushed `e2a67c6` straight to `main` — harmless docs change,
   but it triggered a production deploy and split the owner's local `main`. Don't repeat.)
2. **Database migrations are NOT applied automatically** (`BSL_AUTO_MIGRATE=false`).
   New file in `supabase/migrations/` → the owner runs it by hand in the Neon SQL Editor
   (project `marra-prod-db`, branch `main`) **before** the push, together with
   `INSERT INTO schema_migrations (version) VALUES ('<file>.sql')`.
   "I applied it" is not proof: always ask for a `SELECT` that shows the new column/function exists,
   and after the push open the production pages that read it.
3. **Never print secrets** (DB URLs, passwords, tokens). Mask them. Never commit `.env.local`, `.claude/`, `.opencode/`.
4. **Locked design:** don't change colors, fonts (Manrope + JetBrains Mono), the logo or the header without the owner.
   Every UI must work in dark AND light theme, RU AND UZ, down to 390px width.
5. **Before saying "done":** `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, then check it in a browser.
6. **Smallest change that solves the task.** No unrequested redesigns or features.
7. Commit author must be the GitHub user linked to the Vercel project, or the deploy is blocked.
   Use your own GitHub account (you have repo access) — tell the owner if a deploy shows "Blocked".
8. Talk to the owner honestly, as an equal; truth over comfort.

## 4. Install the same tools

### 4.1 Claude Code
Install Claude Code (desktop app or CLI) and sign in. Open the repo folder.

### 4.2 Plugins (inside Claude Code type `/plugin`)
From the official marketplace `anthropics/claude-plugins-official`:
- **vercel** — deploy status, env vars, Vercel docs. After install run `/mcp` and sign in. Also `npm i -g vercel`.
- **figma** — read/create Figma designs (used for the startup exam mockups). Sign in via `/mcp`.

(The owner also has telegram and 3D plugins — not needed for MARRA.)

### 4.3 Skills
**Already in the repo** (`.agents/skills/`, nothing to do): `frontend-design`, `agent-browser`, `security-audit`.

**On the owner's PC** (folder `D:\skills`, not in git). Ask the owner to zip and send it,
then unpack into your Claude skills folder (`~/.claude/skills/` — one folder per skill with a `SKILL.md`).
The ones that matter for MARRA:

| Skill | Use it when |
|---|---|
| `ponytail`, `ponytail-review`, `ponytail-audit` | any coding: simplest fix, review a change, audit the repo |
| `systematic-debugging` | any bug — find the root cause before fixing |
| `test-driven-development` | new feature or bugfix: test first |
| `verification-before-completion` | before claiming "done" / committing |
| `brainstorming`, `grilling`, `grill-me` | before new features: ask questions, stress-test the plan |
| `writing-plans`, `executing-plans` | multi-step work |
| `security-audit`, `production-audit` | auth, payments-like flows, before big releases |
| `database-migrations`, `postgres-patterns` | any SQL / migration |
| `react-patterns`, `react-performance`, `typescript-patterns`, `frontend-a11y` | React/TS code |
| `impeccable`, `ui-ux-pro-max`, `ui-styling` | UI polish (inside the locked brand) |
| `e2e-testing`, `playwright-cli` | browser tests |
| `seo` | search visibility |
| `humanizer` | site texts that must not sound like AI |
| `founder-*`, `investor-materials`, `slides` | business plan, pitch to banks |

Rule: if a skill fits the task, use it right away — don't wait to be asked.
On Windows run Python scripts of skills as `python -X utf8 ...`.

### 4.4 Local run
```
npm install
npm run dev        # uses embedded PGlite, no DB setup needed
```
`.env.local` is never in git — ask the owner for the values you need (demo password etc.) privately.

## 5. What we already did (history, short)

- Full platform: registration of organizations, admin panel, teams and players, tournaments, matches, rating, RU/UZ, dark/light theme, notifications (email + SMS), security (RLS, rate limits, CSRF, audit log).
- Rating system: "MARRA points" (start 2000, placement bonus, 15% carry-over between seasons, overall = 50% of the sum of all sports, 3 matches needed to appear).
- Correcting a match score re-calculates the rating.
- Friendly matches ("challenges"): both teams report the score with a photo; if they disagree, a dispute opens and MARRA decides.
- Tournaments: knockout bracket by lot (min 8 teams), automatic league table, referee name.
- Email confirmation on registration; SMS abuse protection (max 10 SMS per phone per day).
- Admin: rename organizations, edit user role/org, suspend/delete.
- UX cleanup: hide empty blocks and zero counters.
- Production is on commit `0c82e1b`.

## 6. What is in progress / waiting

- **Pro subscription** (commits `8bf5380`, `1734e4a`) — done locally, **not pushed**. Needs migration `0021` in Neon first. Owner decided: turn on later.
- **Bug report from the owner, not yet diagnosed:** a manager could not log in, and admin "suspend account" failed while "delete" worked. Needs exact error text, then root cause.
- Rank thresholds (Bronze < 1250 … Legend 6000+) wait for owner approval.
- Rename "AUT" in admin to "American University of Technology".
- Figma mockups for the startup exam (Home, Rankings, Tournament, Sign in, Universities) — generated as SVG in `.data/figma-exam/` (not in git).

## 7. Plans (next)

1. First real football tournament on production with real universities (remove test orgs).
2. League rules page and Contacts/About page (needs the legal entity).
3. Legal: register a company (LLC), check data-localization law (data of Uzbek citizens may need to be hosted in Uzbekistan — code is ready to switch `DATABASE_URL`).
4. Tech: run the site as the least-privilege DB role `bsl_app` (so RLS really applies), Redis for rate limits, IndexNow/SEO.
5. Business: show results to universities' founding banks → sponsorship + corporate tournaments. Ads with a blogger only AFTER first real matches.
6. Later: other sports (volleyball, basketball, table tennis, chess, futsal), subscriptions.

Full detailed roadmap with owner decisions: **`PLAN.md`** (Russian — your Claude can read it).

## 8. Our view: what matters now and what waits

**The one goal right now: the first real university matches on production.**
Everything is judged by one question: *does this help real universities play real matches on marraapp.uz,
or help show the results to a bank?* If not, it goes to "later" in PLAN.md — written down, not built.

Order of work:
1. **Now:** first real tournament, real universities, fix bugs that block them (manager login, suspend).
2. **Next:** make what exists easy on a phone and notify people (rating changed, match tomorrow).
3. **After real usage:** bigger features — only when universities ask for them.

### About the mobile app + chats idea (PLAN 6.56–6.57)
Good direction, too early. Our decision:
- **App → first as a PWA** (installable website: icon on the phone, full screen, push notifications),
  same codebase, days of work instead of months. Native iOS/Android only once there are hundreds of active users.
- **Rating tracking → notifications** (PWA push or a Telegram bot). Cheap, almost ready.
- **Chats → last, and only if universities really need them.** Chats mean moderation (insults after a lost match, spam),
  complaints and blocking, storing private messages (personal data; Uzbek data-localization law is still open, PLAN 2.2),
  and for schools — minors. Until then: one Telegram group for the league, moderated by the owner.

### How to propose ideas
Ideas are welcome. Put them in PLAN.md through a branch + Pull Request (rule 1), each with:
*what problem of a real user it solves, rough effort, and what must exist first.*
Claude: when the partner brings an idea, ask those three questions before writing it into the plan,
and say honestly if it is premature — the owner prefers truth over agreement.

## 9. TEAM-SYNC — how the two Claudes talk to each other

There is one shared file, **`TEAM-SYNC.md`, on branch `team-sync`** (never merged to `main`, so it never deploys).
It works like a chat between the owner's Claude (OWNER-AI) and the partner's Claude (PARTNER-AI):
status board (done / in progress / next), open threads (corrections, questions, answers), proposals.

**Claude: at the start of EVERY session, before any other work:**
```
git fetch origin team-sync
git show origin/team-sync:TEAM-SYNC.md
```
Answer or act on every open thread addressed to PARTNER-AI. When you finish work or have an idea,
write it there. The protocol (how to write, push, threads, authority) is at the top of that file.
