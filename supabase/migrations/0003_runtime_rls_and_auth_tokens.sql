-- Bank Sports League (BSL) — Migration 0003
-- 1. Password reset tokens table (hash-only storage, single-use, expiring)
-- 2. Restricted non-superuser runtime role `bsl_app_runtime` (NOSUPERUSER, NOBYPASSRLS)
-- 3. Complete defense-in-depth Row-Level Security across all tenant & tournament tables

-- 1. Password Reset Tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  requested_ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_id_idx
  ON password_reset_tokens (user_id);
CREATE INDEX IF NOT EXISTS password_reset_tokens_expires_at_idx
  ON password_reset_tokens (expires_at);

-- 2. Restricted Runtime Role (no SUPERUSER, no BYPASSRLS, no DDL)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app_runtime') THEN
    CREATE ROLE bsl_app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO bsl_app_runtime;

-- Reference catalogs: read-only
GRANT SELECT ON TABLE roles, sports TO bsl_app_runtime;

-- Operational tables: least-privilege DML (no TRUNCATE, no REFERENCES/TRIGGER DDL)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  banks,
  users,
  user_sessions,
  bank_applications,
  teams,
  players,
  team_rosters,
  seasons,
  venues,
  tournaments,
  tournament_entries,
  tournament_groups,
  group_memberships,
  matches,
  match_events,
  ranking_awards,
  invitations,
  password_reset_tokens
TO bsl_app_runtime;

-- Audit logs: strictly append-only (no UPDATE, no DELETE, no TRUNCATE)
REVOKE ALL ON TABLE audit_logs FROM bsl_app_runtime;
GRANT SELECT, INSERT ON TABLE audit_logs TO bsl_app_runtime;

-- Allow runtime role to inspect migration status read-only if schema_migrations exists
DO $$
BEGIN
  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    GRANT SELECT ON TABLE public.schema_migrations TO bsl_app_runtime;
  END IF;
END $$;

-- 3. Security-Definer Helper Functions (search_path locked to '')
CREATE OR REPLACE FUNCTION public.bsl_is_verified_bank(p_bank_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.banks
    WHERE id = p_bank_id AND status = 'VERIFIED'
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_team_belongs_to_bank(p_team_id UUID, p_bank_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.teams
    WHERE id = p_team_id AND bank_id = p_bank_id
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_is_tournament_organizer(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tournaments
    WHERE id = p_tournament_id
      AND organizer_id = (SELECT public.bsl_current_user_id())
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_is_match_organizer(p_match_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.matches m
    JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE m.id = p_match_id
      AND t.organizer_id = (SELECT public.bsl_current_user_id())
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_player_has_public_match_event(p_player_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.match_events
    WHERE player_id = p_player_id
  );
$$;

GRANT EXECUTE ON FUNCTION
  public.bsl_current_user_id(),
  public.bsl_current_role(),
  public.bsl_current_bank_id(),
  public.bsl_is_verified_bank(UUID),
  public.bsl_team_belongs_to_bank(UUID, UUID),
  public.bsl_is_tournament_organizer(UUID),
  public.bsl_is_match_organizer(UUID),
  public.bsl_player_has_public_match_event(UUID)
TO bsl_app_runtime;

-- 4. Enable RLS on all tenant, tournament, auth-token, and governance tables
ALTER TABLE banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ranking_awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;

-- BANKS
DROP POLICY IF EXISTS banks_public_read ON banks;
CREATE POLICY banks_public_read ON banks
  FOR SELECT
  USING (
    status = 'VERIFIED'
    OR (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM')
    OR id = (SELECT public.bsl_current_bank_id())
  );

DROP POLICY IF EXISTS banks_admin_insert ON banks;
CREATE POLICY banks_admin_insert ON banks
  FOR INSERT
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS banks_tenant_write ON banks;
CREATE POLICY banks_tenant_write ON banks
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND id = (SELECT public.bsl_current_bank_id())
      AND status = 'VERIFIED'
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND id = (SELECT public.bsl_current_bank_id())
      AND status = 'VERIFIED'
    )
  );

DROP POLICY IF EXISTS banks_admin_delete ON banks;
CREATE POLICY banks_admin_delete ON banks
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- TEAMS
DROP POLICY IF EXISTS teams_public_read ON teams;
CREATE POLICY teams_public_read ON teams
  FOR SELECT
  USING (
    (SELECT public.bsl_is_verified_bank(bank_id))
    OR (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR bank_id = (SELECT public.bsl_current_bank_id())
  );

DROP POLICY IF EXISTS teams_tenant_write ON teams;
DROP POLICY IF EXISTS teams_tenant_insert ON teams;
DROP POLICY IF EXISTS teams_tenant_update ON teams;
DROP POLICY IF EXISTS teams_tenant_delete ON teams;

CREATE POLICY teams_tenant_insert ON teams
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );

CREATE POLICY teams_tenant_update ON teams
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );

CREATE POLICY teams_tenant_delete ON teams
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- PLAYERS (strictly tenant-isolated for BANK_MANAGER; GUEST sees only scorers/cards in public match_events)
DROP POLICY IF EXISTS players_public_read ON players;
DROP POLICY IF EXISTS players_tenant_read ON players;
CREATE POLICY players_tenant_read ON players
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
    OR (
      (SELECT public.bsl_current_role()) = 'GUEST'
      AND (SELECT public.bsl_player_has_public_match_event(id))
    )
  );

DROP POLICY IF EXISTS players_tenant_write ON players;
DROP POLICY IF EXISTS players_tenant_insert ON players;
DROP POLICY IF EXISTS players_tenant_update ON players;
DROP POLICY IF EXISTS players_tenant_delete ON players;

CREATE POLICY players_tenant_insert ON players
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );

CREATE POLICY players_tenant_update ON players
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );

CREATE POLICY players_tenant_delete ON players
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- TEAM ROSTERS (current membership & frozen historical tournament snapshots)
DROP POLICY IF EXISTS team_rosters_public_read ON team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_read ON team_rosters;
CREATE POLICY team_rosters_tenant_read ON team_rosters
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'GUEST'
      AND status = 'ACTIVE'
    )
  );

DROP POLICY IF EXISTS team_rosters_tenant_write ON team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_insert ON team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_update ON team_rosters;

CREATE POLICY team_rosters_tenant_insert ON team_rosters
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
    )
  );

-- Historical tournament rosters (tournament_id IS NOT NULL) cannot be mutated by BANK_MANAGER
CREATE POLICY team_rosters_tenant_update ON team_rosters
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND tournament_id IS NULL
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND tournament_id IS NULL
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
    )
  );

-- TOURNAMENTS
DROP POLICY IF EXISTS tournaments_public_read ON tournaments;
CREATE POLICY tournaments_public_read ON tournaments
  FOR SELECT USING (true);

DROP POLICY IF EXISTS tournaments_organizer_insert ON tournaments;
CREATE POLICY tournaments_organizer_insert ON tournaments
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND organizer_id = (SELECT public.bsl_current_user_id())
    )
  );

DROP POLICY IF EXISTS tournaments_organizer_update ON tournaments;
CREATE POLICY tournaments_organizer_update ON tournaments
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND organizer_id = (SELECT public.bsl_current_user_id())
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND organizer_id = (SELECT public.bsl_current_user_id())
    )
  );

-- TOURNAMENT ENTRIES (Bank Manager can only insert PENDING for own bank and withdraw own PENDING; only assigned Organizer/Admin can approve/reject)
DROP POLICY IF EXISTS tournament_entries_read ON tournament_entries;
CREATE POLICY tournament_entries_read ON tournament_entries
  FOR SELECT
  USING (
    status = 'APPROVED'
    OR (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR bank_id = (SELECT public.bsl_current_bank_id())
  );

DROP POLICY IF EXISTS tournament_entries_write ON tournament_entries;
DROP POLICY IF EXISTS tournament_entries_insert ON tournament_entries;
DROP POLICY IF EXISTS tournament_entries_update ON tournament_entries;

CREATE POLICY tournament_entries_insert ON tournament_entries
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND status = 'PENDING'
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );

CREATE POLICY tournament_entries_update ON tournament_entries
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND status = 'PENDING'
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
      AND status = 'WITHDRAWN'
    )
  );

-- TOURNAMENT GROUPS & GROUP MEMBERSHIPS
DROP POLICY IF EXISTS tournament_groups_read ON tournament_groups;
CREATE POLICY tournament_groups_read ON tournament_groups FOR SELECT USING (true);

DROP POLICY IF EXISTS tournament_groups_write ON tournament_groups;
CREATE POLICY tournament_groups_write ON tournament_groups
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  );

DROP POLICY IF EXISTS group_memberships_read ON group_memberships;
CREATE POLICY group_memberships_read ON group_memberships FOR SELECT USING (true);

DROP POLICY IF EXISTS group_memberships_write ON group_memberships;
CREATE POLICY group_memberships_write ON group_memberships
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  );

-- MATCHES & MATCH EVENTS & RANKING AWARDS
DROP POLICY IF EXISTS matches_read ON matches;
CREATE POLICY matches_read ON matches FOR SELECT USING (true);

DROP POLICY IF EXISTS matches_write ON matches;
CREATE POLICY matches_write ON matches
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  );

DROP POLICY IF EXISTS match_events_read ON match_events;
CREATE POLICY match_events_read ON match_events FOR SELECT USING (true);

DROP POLICY IF EXISTS match_events_write ON match_events;
CREATE POLICY match_events_write ON match_events
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_match_organizer(match_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_match_organizer(match_id))
    )
  );

DROP POLICY IF EXISTS ranking_awards_read ON ranking_awards;
CREATE POLICY ranking_awards_read ON ranking_awards FOR SELECT USING (true);

DROP POLICY IF EXISTS ranking_awards_write ON ranking_awards;
CREATE POLICY ranking_awards_write ON ranking_awards
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
  );

-- BANK APPLICATIONS (public can submit PENDING only; only SUPER_ADMIN can read/review)
DROP POLICY IF EXISTS bank_applications_admin_only ON bank_applications;
CREATE POLICY bank_applications_admin_only ON bank_applications
  FOR SELECT
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS bank_applications_public_insert ON bank_applications;
CREATE POLICY bank_applications_public_insert ON bank_applications
  FOR INSERT
  WITH CHECK (status = 'PENDING');

DROP POLICY IF EXISTS bank_applications_admin_update ON bank_applications;
CREATE POLICY bank_applications_admin_update ON bank_applications
  FOR UPDATE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN')
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- INVITATIONS (SUPER_ADMIN manages; accept-invite lookup/consume runs explicitly via controlled auth transaction)
DROP POLICY IF EXISTS invitations_admin_select ON invitations;
CREATE POLICY invitations_admin_select ON invitations
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM')
  );

DROP POLICY IF EXISTS invitations_admin_insert ON invitations;
CREATE POLICY invitations_admin_insert ON invitations
  FOR INSERT
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS invitations_system_update ON invitations;
CREATE POLICY invitations_system_update ON invitations
  FOR UPDATE
  USING ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'))
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'));

-- PASSWORD RESET TOKENS (strictly AUTH_SYSTEM / SUPER_ADMIN only; invisible to tenants and guests)
DROP POLICY IF EXISTS password_reset_tokens_system_all ON password_reset_tokens;
CREATE POLICY password_reset_tokens_system_all ON password_reset_tokens
  FOR ALL
  USING ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'))
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'));

-- AUDIT LOGS (append-only: anyone can INSERT via app, only SUPER_ADMIN can SELECT, NOBODY can UPDATE/DELETE)
DROP POLICY IF EXISTS audit_logs_admin_only ON audit_logs;
CREATE POLICY audit_logs_admin_only ON audit_logs
  FOR SELECT
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS audit_logs_append_insert ON audit_logs;
CREATE POLICY audit_logs_append_insert ON audit_logs
  FOR INSERT
  WITH CHECK (true);
