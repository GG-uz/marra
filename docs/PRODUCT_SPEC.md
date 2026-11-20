# Bank Sports League (BSL) — Product Specification

## 1. Product Vision
**Bank Sports League (BSL)** is Uzbekistan's centralized digital platform for organizing, governing, and showcasing official interbank sports competitions.

- **Tagline:** `ONE LEAGUE. MANY BANKS. ONE CHAMPION.`
- **Target Market:** Banking industry of Uzbekistan (commercial, state, private, and digital banks operating in Uzbekistan).
- **Primary Pilot Sport:** Football (with multi-sport data model ready for Volleyball, Basketball, Table Tennis, Chess, and Futsal).

## 2. End-to-End MVP Workflow
Every transition persists in PostgreSQL:
1. **Bank Verification:** Official bank representative submits verification application -> `SUPER_ADMIN` verifies authority and approves -> Bank becomes verified (`VERIFIED`) and representative gets `BANK_MANAGER` access bound to that bank.
2. **Team Creation:** `BANK_MANAGER` creates a sport-specific team for their bank.
3. **Player Registration:** `BANK_MANAGER` registers players under their bank and assigns them to a team roster (storing current membership and tournament-specific historical roster snapshots separately).
4. **Tournament Creation & Application:** `ORGANIZER` (or `SUPER_ADMIN`) creates a tournament in an active season and opens registration (`REGISTRATION_OPEN`). `BANK_MANAGER` applies with an eligible team and valid roster.
5. **Approval:** `ORGANIZER` reviews and approves or rejects each `tournament_entries` application (enforcing at most one counted team per bank per tournament for pilot rules).
6. **Group Stage & Scheduling:** `ORGANIZER` configures groups, assigns approved teams to groups, and schedules fixtures with venues and UTC kickoff times (displayed in `Asia/Tashkent`).
7. **Match Operations & Results:** `ORGANIZER` controls match statuses (`SCHEDULED`, `LIVE`, `FINISHED`, `POSTPONED`, `CANCELLED`), records match events (goals, cards, penalties), and confirms official results transactionally.
8. **Standings & Tie-Breakers:** Confirmed group matches automatically recompute football standings (`W=3, D=1, L=0`, played, won, drawn, lost, GF, GA, GD, PTS) sorted by Points -> Goal Difference -> Goals Scored -> explicit organizer tie-breaker resolution when deterministic rules tie.
9. **Knockout Bracket & Progression:** Quarterfinals, semifinals, third-place match (optional), and final automatically advance confirmed winners (including penalty shootouts on knockout draws) to the next bracket slot until a **Champion** is crowned.
10. **Official Completion & Bank Ranking:** When all required matches are finished and confirmed, `ORGANIZER` or `SUPER_ADMIN` officially closes the tournament (`COMPLETED`). The ranking engine awards pilot season points (`1st: 100`, `2nd: 70`, `3rd: 50`, `4th: 30`, `Participants: 10`) using an immutable policy snapshot stored on the tournament, preventing duplicate awards and enforcing one counted team per bank.

## 3. Roles & Permissions Matrix

| Capability | GUEST | BANK_MANAGER | ORGANIZER | SUPER_ADMIN |
| :--- | :---: | :---: | :---: | :---: |
| Browse public banks, tournaments, schedules, matches, standings, rankings | Yes | Yes | Yes | Yes |
| Submit bank representative verification application | Yes | No | No | No |
| Edit own verified bank profile (permitted fields) | No | Own Bank Only | No | Yes |
| Create/manage teams & register players | No | Own Bank Only | No | Yes |
| Apply to open tournaments & manage tournament rosters | No | Own Bank Only | No | Yes |
| Create/edit assigned tournaments, groups, fixtures | No | No | Assigned | Yes |
| Approve/reject tournament entries | No | No | Assigned | Yes |
| Control match status (`LIVE` etc.) & confirm official results | No | No | Assigned | Yes |
| Complete tournament & trigger ranking awards | No | No | Assigned | Yes |
| Verify/approve banks & representatives | No | No | No | Yes |
| Manage users, roles, assign organizers, view audit logs | No | No | No | Yes |

## 4. Localization
- Supported languages: **Russian (`ru`, default)** and **Uzbek Latin (`uz`)**.
- All navigation, status badges, validation errors, tables, empty states, and dashboard labels are loaded from dedicated localization dictionaries (`src/i18n/ru.ts`, `src/i18n/uz.ts`), persisted via locale cookie (`bsl_locale`).

## 5. Strict MVP Boundaries (Out of Scope for v1)
- No university leagues, public amateur leagues, or non-bank corporations.
- No individual player login accounts.
- No mobile apps, automated video streaming, AI analytics, online payments, venue booking marketplace, sponsor marketplace, or social feeds.
- Production database starts **empty** of fictional tournaments, teams, and participation records (only reference `roles` and `sports` catalogs are seeded during schema migration). Demo data lives solely in an isolated developer seed script (`npm run db:seed`).
