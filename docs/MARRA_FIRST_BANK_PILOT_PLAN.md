# MARRA — First Bank Pilot Plan
## Safely Onboarding the First 2–3 Real Banks in Uzbekistan (2-Person Team)

**Project:** `D:\AI\Bank Sports League` (Brand: **MARRA**)  
**Target Scope:** 2–3 real Uzbekistan commercial banks · 1 pilot sport (football / mini-football) · 1 pilot tournament (4–6 teams) · 2-person operations team · \$100–\$200 initial infrastructure budget.  
**Core Principle:** Deliver **one flawless, trustworthy interbank tournament** before expanding to more banks, insurance companies, or new sports.

---

## 1. Strategic Guardrails (What NOT to Do During Pilot)

1. **Do NOT expand to insurance companies, universities, or other sports yet.** Keep 100% of product, copy, and operational effort focused on making the first 2–3 Uzbekistan banks delighted.
2. **Do NOT import synthetic demo data into production.** Production starts completely empty (zero demo banks, zero fake matches, zero demo credentials).
3. **Do NOT leave unrestricted `/register` unmonitored.** Because `/register` currently has no email-verification step or automated approval email (Audit Finding P1-1), onboard your first 2–3 pilot banks using **controlled `/admin` Invitations** (`/invite/[token]`) + direct Telegram/phone coordination.
4. **Do NOT over-promise regulatory or Central Bank status.** Position MARRA honestly as an independent corporate sports competition platform organizing interbank tournaments in Uzbekistan.

---

## 2. Two-Person Role Split

| Role | Owner | Core Responsibilities |
|---|---|---|
| **Founder A — Platform & Tech Operations (`SUPER_ADMIN`)** | Tech Lead | VPS/Docker/PostgreSQL/HTTPS operations, SMTP deliverability, nightly backup & restore verification, bank account provisioning & invitations, audit log review, emergency rollback. |
| **Founder B — League & Bank Relations (`ORGANIZER`)** | Operations Lead | Bank HR/sports committee outreach, pilot agreement & employee roster consent collection, tournament setup, match scheduling, live matchday score confirmation, Telegram support (`@Xabibullayev_007`). |

*(Keep both founders' SSH keys and password-manager recovery access documented so neither founder is a single point of failure.)*

---

## 3. Four-Phase Onboarding & Pilot Execution Roadmap (6 Weeks)

### Phase A — Pre-Pilot Dry Run (Week 1 · Internal Only, Zero External Banks)
*Prerequisite:* All **P0** items in `docs/MARRA_PRODUCTION_LAUNCH_CHECKLIST.md` completed.
1. Bootstrap Founder A (`SUPER_ADMIN`) on clean production DB.
2. Founder A invites Founder B (`ORGANIZER`) via `/admin` → confirm real SMTP invitation lands in inbox with `SPF/DKIM/DMARC = PASS` and Founder B activates account via `/invite/[token]`.
3. Create **1 internal test season** and **1 test tournament** with 2 temporary internal test banks, walk through the entire workflow (create team → add 5+ players → submit tournament entry → approve → group match → result → knockout → complete → verify rankings → archive/clean up test records, or better: run the dry run on a clean test DB snapshot BEFORE wiping to clean production state so production has zero test debris!).
4. Execute one real **Password Reset** (`/forgot-password`) and one real **PostgreSQL restore verification** (`restore-verify.sh`).

### Phase B — Controlled Onboarding of First 2–3 Real Banks (Weeks 2–3)
Target **2 to 3 friendly, sports-active commercial banks in Tashkent** (e.g., banks that already play corporate mini-football or have active HR/youth committees).

For each pilot bank, follow this exact **6-step white-glove onboarding flow**:
1. **Simple 1-Page Pilot Agreement & Consent Check:**
   - Confirm the designated Bank Representative (HR / Corporate Sports Coordinator: full name, corporate email, phone, job title).
   - Bank confirms it has employee permission to display participating players' full names, jersey numbers, positions, and birth years on MARRA's public tournament/match pages (no passports, PINFLs, or private contact info are ever collected).
   - Bank supplies official approved bank logo (PNG/WebP/JPEG, <= 1 MB) for its profile.
2. **Direct Verified Bank Creation + Invitation (Preferred Pilot Path):**
   - Founder A creates the verified bank profile in `/admin` (without entering a shared password!).
   - Founder A sends a single-use **Invitation** (`/admin` → `BANK_MANAGER` assigned to that bank) to the representative's **official corporate bank email** (`@bank.uz`).
   - *Why invite-first beats self-registration for the pilot:* It mathematically verifies mailbox ownership, guarantees zero passwords ever pass over Telegram/phone, and proves live corporate bank SMTP deliverability before matchday!
3. **15-Minute Live Onboarding Call / Screen-Share:**
   - Representative clicks the email link (`/invite/[token]`), sets their own password (using the show/hide toggle if needed), and lands in `/dashboard`.
   - Together, upload the bank logo, verify RU/UZ bank description, create their football team (`/dashboard/teams`), and enter initial roster players.
   - Show the representative the Telegram support link in their dashboard and confirm they can log out and log back in cleanly.
4. **Tournament Entry Submission:**
   - Founder B publishes the Pilot Tournament (e.g., *MARRA Interbank Pilot Cup 2026*, `REGISTRATION_OPEN`, clear RU/UZ rules, realistic `minRosterSize` = 5–7, `maxRosterSize` = 15–18).
   - Each bank submits its team & roster via `/dashboard/applications` (each bank can field 1 team; if 2 banks join, allow 2 squads per bank for a 4-team pilot cup, OR invite 3–4 banks for a crisp 4-team round-robin + final!).
   - Founder B approves entries in `/organizer` and verifies roster completeness.
5. **Pre-Matchday Schedule Publication (At Least 72 Hours Before Kickoff):**
   - Founder B assigns groups, sets Tashkent venues and kickoff times (`Asia/Tashkent` UTC+5), and shares public tournament URLs with bank coordinators so employees and colleagues can view schedules on mobile (`390px`) and desktop.
6. **Pre-Matchday Tech Check (Evening Before Kickoff):**
   - Verify fresh nightly encrypted backup completed cleanly (`backup-postgres.sh` + `offsite-sync.sh`).
   - Verify `/api/health` is `200 OK` and VPS disk/RAM headroom is healthy.

### Phase C — Running the First Live Pilot Tournament (Weeks 4–5)
- **Matchday Live Protocol:**
  - Founder B (on mobile or tablet at the pitch) toggles the active match to `LIVE` (`В эфире` / `Jonli`) at kickoff.
  - Within 5 minutes of full time, Founder B enters final score, goal scorers / cards (optional), and penalties (if knockout draw) — standings and bracket update instantaneously for spectators across all participating banks!
  - If a score correction is needed before tournament completion, amend cleanly in `/organizer` (audit-logged automatically); if a group tie occurs, resolve explicitly via the tiebreak control.
- **Support SLA During Pilot:**
  - Respond to bank coordinator questions via Telegram (`@Xabibullayev_007`) within **15 minutes on matchdays** and **2 business hours on weekdays**.
  - Never reset passwords manually by sending plaintext passwords — always direct users to `/forgot-password` (or re-verify SMTP if an email bounces).
- **Tournament Completion:**
  - After the final match is verified by all team captains, Founder B triggers **Official Completion** (`completeTournament` ConfirmDialog) — locking match scores permanently and awarding pilot seasonal ranking points once.

### Phase D — Post-Tournament Retrospective & Expansion Gate (Week 6)
Within 5 business days after the pilot final:
1. Collect structured feedback from each bank representative (10-minute call or short form):
   - Did login, invitation emails, and password reset work cleanly through bank corporate IT/mail filters?
   - Was roster creation and tournament entry effortless on mobile and desktop?
   - Did employees enjoy checking live standings, schedules, and rankings?
   - What 1–2 missing capabilities would make them commit to a full 8–12 bank season?
2. Export/inspect platform telemetry (uptime %, backup verification status, zero cross-bank incidents, support ticket count).
3. **Go / No-Go Criteria Before Scaling Beyond 3 Banks:**
   - `>= 99.5%` uptime during the pilot tournament with zero data loss or broken backups.
   - `100%` of real bank invitation and password-reset emails delivered cleanly (zero spam-folder failures).
   - At least **2 pilot banks** confirm in writing they want to join the next tournament season.
   - All **P1** items resolved (including automated `/register` email verification & approval notifications before opening public bank self-registration, and confirmed legal Privacy Notice / trademark screening).
   - Only AFTER Season 1 succeeds with 4–8 banks should MARRA consider adding insurance companies or additional sports.
