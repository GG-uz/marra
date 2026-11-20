# Bank Sports League (BSL) — Database Schema Specification

All 19 required domain entities plus `user_sessions` and `password_reset_tokens` (21 tables total) are implemented in normalized PostgreSQL DDL in [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql), [`0002_rls_policies.sql`](../supabase/migrations/0002_rls_policies.sql), [`0003_runtime_rls_and_auth_tokens.sql`](../supabase/migrations/0003_runtime_rls_and_auth_tokens.sql), and [`0004_reapply_withdrawn_entries_rls.sql`](../supabase/migrations/0004_reapply_withdrawn_entries_rls.sql).

## 1. Conventions (Adopted from Supabase Postgres Best Practices)
- **Primary Keys:** `uuid` generated via `gen_random_uuid()`.
- **Timestamps:** `timestamptz` stored strictly in UTC; rendered in `Asia/Tashkent` (`UTC+5`).
- **Foreign Key Indexes:** Every foreign key column has an explicit B-tree index (`schema-foreign-key-indexes`).
- **Idempotency:** Migrations are safe and tracked in `schema_migrations`.
- **RLS Performance:** Helper functions use `security definer set search_path = ''` and policy predicates wrap session lookups in `(select ...)` (`security-rls-performance`).
- **Clean Production Start:** Only static catalog lookup tables (`roles`, `sports`) are populated by migration. Zero fictional banks, teams, tournaments, or matches exist until real records are created or an engineer explicitly executes `npm run db:seed` in development.

## 2. Core Entities

| # | Table | Purpose | Key Constraints & Indexes |
| :--- | :--- | :--- | :--- |
| 1 | `roles` | Canonical RBAC roles (`SUPER_ADMIN`, `ORGANIZER`, `BANK_MANAGER`, `GUEST`) | `UNIQUE (code)` |
| 2 | `banks` | Registered Uzbekistan banks | `UNIQUE (slug)`, `UNIQUE (license_number)` (nullable partial unique), `CHECK (status IN ('PENDING','VERIFIED','SUSPENDED','REJECTED'))` |
| 3 | `users` | Authenticated platform profiles (`users / profiles`) | `UNIQUE (email)`, `FK role_id -> roles(id)`, `FK bank_id -> banks(id)`, `scrypt` password hash |
| 4 | `user_sessions` | Revocable server-side auth sessions | `UNIQUE (token_hash)`, `FK user_id -> users(id)`, indexed on `user_id` & `expires_at` |
| 5 | `bank_applications` | Representative onboarding & bank verification requests | `FK reviewed_by -> users(id)`, `FK approved_bank_id -> banks(id)`, status check |
| 6 | `sports` | Supported sports (`football` pilot + extensible future catalog) | `UNIQUE (slug)` |
| 7 | `teams` | Bank sports teams per sport | `UNIQUE (bank_id, sport_id, name)`, `FK bank_id`, `FK sport_id` |
| 8 | `players` | Bank player registry (no player login accounts in MVP) | `FK bank_id`, `FK primary_team_id`, minimal non-sensitive fields |
| 9 | `team_rosters` | Historical & tournament-scoped player rosters (separate from current team membership) | `FK team_id`, `FK player_id`, `FK tournament_id` (nullable for active squad; non-null for frozen tournament roster), `UNIQUE (team_id, player_id, tournament_id)` (via coalesced unique index) |
| 10 | `seasons` | Competition seasons (e.g., `2026`) | `UNIQUE (slug)`, single active season index |
| 11 | `venues` | Match locations in Uzbekistan | Indexed by `city` |
| 12 | `tournaments` | Interbank tournaments with format, rules, and immutable ranking policy snapshot | `UNIQUE (slug)`, `FK season_id`, `FK sport_id`, `FK organizer_id`, `FK champion_team_id`, `ranking_policy_json jsonb`, `status` check |
| 13 | `tournament_entries` | Bank team registrations & organizer approval status | `UNIQUE (tournament_id, team_id)`, partial unique index enforcing max 1 approved/pending counted team per bank per tournament (`UNIQUE (tournament_id, bank_id) WHERE status IN ('PENDING','APPROVED')`) |
| 14 | `tournament_groups` | Configurable groups per tournament (Group A, B, etc.) | `UNIQUE (tournament_id, code)` |
| 15 | `group_memberships` | Teams assigned to groups + persisted computed standings cache + manual tie-break order | `UNIQUE (group_id, team_id)`, `UNIQUE (tournament_id, team_id)`, stores `played, won, drawn, lost, goals_for, goals_against, goal_difference, points, manual_tiebreak_rank` |
| 16 | `matches` | Group & knockout fixtures, explicit status, official score, penalties, bracket linkage | `FK tournament_id`, `FK group_id`, `FK home_team_id`, `FK away_team_id`, `FK venue_id`, `FK next_match_id`, `stage`, `status`, `result_confirmed_by`, `result_confirmed_at` |
| 17 | `match_events` | Goals, own goals, yellow/red cards, penalty shootout events | `FK match_id`, `FK team_id`, `FK player_id`, `minute` check |
| 18 | `ranking_awards` | Immutable season bank ranking awards generated on tournament completion | `UNIQUE (tournament_id, bank_id)` preventing duplicate awards & enforcing 1 counted team per bank; stores `placement`, `points_awarded`, `policy_snapshot_json` |
| 19 | `invitations` | Admin/organizer invitation tokens for verified representatives & organizers | `UNIQUE (token_hash)`, `FK role_id`, `FK bank_id`, `expires_at` |
| 20 | `audit_logs` | Strictly append-only governance trail (`SELECT, INSERT` only for `bsl_app_runtime`; `UPDATE`/`DELETE` revoked) | `FK actor_user_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `created_at` |
| 21 | `password_reset_tokens` | Single-use, expiring, hash-only password reset tokens (`AUTH_SYSTEM` / `SUPER_ADMIN` RLS only) | `UNIQUE (token_hash)`, `FK user_id -> users(id)`, indexed on `user_id` & `expires_at` |

## 3. Restricted Runtime Role & Transactional Guarantees
- **Least-Privilege Runtime Role (`bsl_app_runtime` / `bsl_app`):** Non-superuser, `NOBYPASSRLS`, no DDL privileges, strictly append-only `audit_logs`. Every tenant-, organizer-, and admin-sensitive query runs inside `withTenantTransaction(actor, fn)` (or `withAuthSystemTransaction(fn)` for controlled auth flows) setting transaction-local `app.current_user_id`, `app.current_role`, and `app.current_bank_id` (`is_local = true`).
- **Match Result Confirmation:** Runs inside a single PostgreSQL transaction: validates organizer ownership -> updates `matches` score, penalty score, winner, status `FINISHED`, and confirmation metadata -> recalculates and updates all `group_memberships` standings for that group (if group stage) OR advances the confirmed winner into `next_match_id` (`home_team_id` or `away_team_id` slot) (if knockout stage) -> writes `audit_logs`.
- **Tournament Completion & Ranking Awards:** Runs inside a single PostgreSQL transaction: checks all required matches are confirmed -> determines 1st, 2nd, 3rd, 4th, and participating placements -> inserts `ranking_awards` with `ON CONFLICT (tournament_id, bank_id) DO NOTHING` guard (or aborts if already completed) -> freezes `tournaments.status = 'COMPLETED'`, `champion_team_id`, `completed_at` -> writes `audit_logs`.
