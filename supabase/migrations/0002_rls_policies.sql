-- Bank Sports League (BSL) — PostgreSQL Row-Level Security Policies
-- Applies Supabase Postgres Best Practices:
--   1. security-rls-basics: enable RLS on tenant-sensitive tables
--   2. security-rls-performance: wrap session getters in (select ...) and security definer functions with search_path = ''

CREATE OR REPLACE FUNCTION public.bsl_current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.bsl_current_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(NULLIF(current_setting('app.current_role', true), ''), 'GUEST');
$$;

CREATE OR REPLACE FUNCTION public.bsl_current_bank_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULLIF(current_setting('app.current_bank_id', true), '')::uuid;
$$;

-- Enable RLS on tenant-owned and governance tables
ALTER TABLE banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournament_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read policies for verified public entities
DROP POLICY IF EXISTS banks_public_read ON banks;
CREATE POLICY banks_public_read ON banks
  FOR SELECT
  USING (
    status = 'VERIFIED'
    OR (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR id = (SELECT public.bsl_current_bank_id())
  );

DROP POLICY IF EXISTS banks_tenant_write ON banks;
CREATE POLICY banks_tenant_write ON banks
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND id = (SELECT public.bsl_current_bank_id())
    )
  );

DROP POLICY IF EXISTS teams_public_read ON teams;
CREATE POLICY teams_public_read ON teams
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS teams_tenant_write ON teams;
CREATE POLICY teams_tenant_write ON teams
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
  );

DROP POLICY IF EXISTS players_public_read ON players;
CREATE POLICY players_public_read ON players
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS players_tenant_write ON players;
CREATE POLICY players_tenant_write ON players
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
  );

DROP POLICY IF EXISTS team_rosters_public_read ON team_rosters;
CREATE POLICY team_rosters_public_read ON team_rosters
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS team_rosters_tenant_write ON team_rosters;
CREATE POLICY team_rosters_tenant_write ON team_rosters
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND EXISTS (
        SELECT 1 FROM public.teams t
        WHERE t.id = team_rosters.team_id
          AND t.bank_id = (SELECT public.bsl_current_bank_id())
      )
    )
  );

DROP POLICY IF EXISTS tournament_entries_read ON tournament_entries;
CREATE POLICY tournament_entries_read ON tournament_entries
  FOR SELECT
  USING (
    status = 'APPROVED'
    OR (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR bank_id = (SELECT public.bsl_current_bank_id())
  );

DROP POLICY IF EXISTS tournament_entries_write ON tournament_entries;
CREATE POLICY tournament_entries_write ON tournament_entries
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND bank_id = (SELECT public.bsl_current_bank_id())
    )
  );

DROP POLICY IF EXISTS bank_applications_admin_only ON bank_applications;
CREATE POLICY bank_applications_admin_only ON bank_applications
  FOR SELECT
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS audit_logs_admin_only ON audit_logs;
CREATE POLICY audit_logs_admin_only ON audit_logs
  FOR SELECT
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');
