-- MARRA v2 — Migration 0007
-- Transition from Bank Sports League (BSL) to MARRA University Platform (Sports + Academics)
--
-- Safety guarantees:
--   1. Dual-stack compatible (PostgreSQL + PGlite).
--   2. Safe matches backfill (ADD NULL -> backfill from tournaments -> SET NOT NULL).
--   3. Preserves all FK links to roles(id) when renaming BANK_MANAGER -> ORG_MANAGER.
--   4. Never runs UPDATE/DELETE on strictly append-only audit_logs.
--   5. Preserves 1-active-team-per-organization-per-tournament unique index & policy_snapshot_json.
--   6. Updates RLS helper functions & policies for ORG_MANAGER, organizations, organization_applications,
--      and new MARRA Rating System tables (organization_discipline_ratings, append-only rating_ledger,
--      and competition_placements).

-- ============================================================================
-- 1. Roles: BANK_MANAGER -> ORG_MANAGER (FK-safe on roles.id)
-- ============================================================================
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.roles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%code%'
  LOOP
    EXECUTE format('ALTER TABLE public.roles DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

UPDATE public.roles
SET code = 'ORG_MANAGER',
    name_ru = 'Представитель организации',
    name_uz = 'Tashkilot vakili',
    description = 'Verified organization profile, teams, player rosters, and tournament applications'
WHERE code = 'BANK_MANAGER';

INSERT INTO public.roles (code, name_ru, name_uz, description)
VALUES (
  'ORG_MANAGER',
  'Представитель организации',
  'Tashkilot vakili',
  'Verified organization profile, teams, player rosters, and tournament applications'
)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.roles
  ADD CONSTRAINT roles_code_check
  CHECK (code IN ('SUPER_ADMIN', 'ORGANIZER', 'ORG_MANAGER', 'GUEST'));

-- ============================================================================
-- 2. Organizations (banks -> organizations; bank_applications -> organization_applications)
-- ============================================================================
ALTER TABLE public.banks RENAME TO organizations;
ALTER TABLE public.bank_applications RENAME TO organization_applications;

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'UNIVERSITY'
    CHECK (type IN ('UNIVERSITY', 'SCHOOL', 'CORPORATE'));

CREATE INDEX IF NOT EXISTS organizations_type_idx ON public.organizations (type);

-- Rename bank_id -> organization_id across all referencing tables
-- (Note: audit_logs has no bank_id column and is strictly append-only — never mutated.)
ALTER TABLE public.users RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.teams RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.players RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.tournament_entries RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.ranking_awards RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.invitations RENAME COLUMN bank_id TO organization_id;
ALTER TABLE public.organization_applications RENAME COLUMN approved_bank_id TO approved_organization_id;

-- ============================================================================
-- 3. Disciplines (sports -> disciplines; sport_id -> discipline_id)
-- ============================================================================
ALTER TABLE public.sports RENAME TO disciplines;

ALTER TABLE public.disciplines
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'SPORTS'
    CHECK (category IN ('SPORTS', 'ACADEMICS')),
  ADD COLUMN IF NOT EXISTS default_scoring_mode TEXT NOT NULL DEFAULT 'ELO'
    CHECK (default_scoring_mode IN ('ELO', 'NON_ELO'));

CREATE INDEX IF NOT EXISTS disciplines_category_idx ON public.disciplines (category);

ALTER TABLE public.teams RENAME COLUMN sport_id TO discipline_id;
ALTER TABLE public.tournaments RENAME COLUMN sport_id TO discipline_id;
ALTER TABLE public.ranking_awards RENAME COLUMN sport_id TO discipline_id;

-- Ensure static reference catalog covers initial MARRA Sports + Academics disciplines
UPDATE public.disciplines
SET category = 'SPORTS',
    default_scoring_mode = 'ELO',
    is_active = TRUE
WHERE slug IN ('football', 'volleyball', 'chess');

INSERT INTO public.disciplines (
  slug, name_ru, name_uz, category, default_scoring_mode, is_active, rules_summary_ru, rules_summary_uz
)
VALUES
  (
    'mathematics',
    'Математика',
    'Matematika',
    'ACADEMICS',
    'NON_ELO',
    TRUE,
    'Университетские олимпиады по математике. Итоговые места фиксируются по протоколу жюри (Non-Elo M-баллы).',
    'Matematika bo''yicha universitet olimpiadalari. Yakuniy o''rinlar hakamlar protokoli asosida belgilanadi.'
  ),
  (
    'it-algorithms',
    'IT и алгоритмы',
    'IT va algoritmlar',
    'ACADEMICS',
    'NON_ELO',
    TRUE,
    'Соревнования по спортивному программированию и алгоритмам (формат ICPC / олимпиада).',
    'Sport dasturlash va algoritmlar bo''yicha musobaqalar (ICPC / olimpiada formati).'
  )
ON CONFLICT (slug) DO UPDATE
SET category = EXCLUDED.category,
    default_scoring_mode = EXCLUDED.default_scoring_mode,
    is_active = EXCLUDED.is_active;

-- ============================================================================
-- 4. Extend tournaments & matches
-- ============================================================================
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS scoring_mode TEXT NOT NULL DEFAULT 'ELO'
    CHECK (scoring_mode IN ('ELO', 'NON_ELO')),
  ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'LOCAL'
    CHECK (tier IN ('LOCAL', 'CITY', 'NATIONAL')),
  ADD COLUMN IF NOT EXISTS is_rated BOOLEAN NOT NULL DEFAULT TRUE;

-- Allow standalone rated matches outside tournaments
ALTER TABLE public.matches
  ALTER COLUMN tournament_id DROP NOT NULL;

-- Safely add discipline_id and season_id: nullable -> backfill from tournaments -> SET NOT NULL
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS discipline_id UUID REFERENCES public.disciplines(id),
  ADD COLUMN IF NOT EXISTS season_id UUID REFERENCES public.seasons(id);

UPDATE public.matches m
SET discipline_id = t.discipline_id,
    season_id = t.season_id
FROM public.tournaments t
WHERE m.tournament_id = t.id
  AND (m.discipline_id IS NULL OR m.season_id IS NULL);

ALTER TABLE public.matches
  ALTER COLUMN discipline_id SET NOT NULL,
  ALTER COLUMN season_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS matches_discipline_id_idx ON public.matches (discipline_id);
CREATE INDEX IF NOT EXISTS matches_season_id_idx ON public.matches (season_id);

-- Expand stage CHECK constraint with 'QUALIFICATION'
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.matches'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%stage%'
  LOOP
    EXECUTE format('ALTER TABLE public.matches DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.matches
  ADD CONSTRAINT matches_stage_check
  CHECK (stage IN ('QUALIFICATION', 'GROUP', 'QUARTERFINAL', 'SEMIFINAL', 'THIRD_PLACE', 'FINAL'));

-- Add match_type and is_rated with hard invariant: QUALIFICATION is never rated
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS match_type TEXT NOT NULL DEFAULT 'CHAMPIONSHIP'
    CHECK (match_type IN ('FRIENDLY', 'QUALIFICATION', 'CHAMPIONSHIP')),
  ADD COLUMN IF NOT EXISTS is_rated BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_qualification_unrated_check;

ALTER TABLE public.matches
  ADD CONSTRAINT matches_qualification_unrated_check
  CHECK (match_type <> 'QUALIFICATION' OR is_rated = FALSE);

-- ============================================================================
-- 5. New Tables: MARRA Rating System & Academic Placements
-- ============================================================================

-- 5a. Current per-season M-Rating per Organization & Discipline
CREATE TABLE IF NOT EXISTS public.organization_discipline_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  discipline_id UUID NOT NULL REFERENCES public.disciplines(id) ON DELETE CASCADE,
  rating_m INTEGER NOT NULL DEFAULT 1000 CHECK (rating_m >= 500),
  peak_rating_m INTEGER NOT NULL DEFAULT 1000 CHECK (peak_rating_m >= 500),
  rated_events_count INTEGER NOT NULL DEFAULT 0 CHECK (rated_events_count >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  draws INTEGER NOT NULL DEFAULT 0 CHECK (draws >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (season_id, organization_id, discipline_id)
);

CREATE INDEX IF NOT EXISTS org_disc_ratings_season_id_idx
  ON public.organization_discipline_ratings (season_id);
CREATE INDEX IF NOT EXISTS org_disc_ratings_organization_id_idx
  ON public.organization_discipline_ratings (organization_id);
CREATE INDEX IF NOT EXISTS org_disc_ratings_discipline_id_idx
  ON public.organization_discipline_ratings (discipline_id);
CREATE INDEX IF NOT EXISTS org_disc_ratings_leaderboard_idx
  ON public.organization_discipline_ratings (season_id, discipline_id, rating_m DESC);

-- 5b. Strictly append-only M-points mutation ledger
CREATE TABLE IF NOT EXISTS public.rating_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  discipline_id UUID NOT NULL REFERENCES public.disciplines(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (
    source_type IN ('ELO_MATCH', 'NON_ELO_TOURNAMENT', 'SEASON_RESET', 'MANUAL_ADJUSTMENT')
  ),
  source_id UUID,
  rating_before INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  rating_after INTEGER NOT NULL CHECK (rating_after >= 500),
  meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS rating_ledger_season_id_idx
  ON public.rating_ledger (season_id);
CREATE INDEX IF NOT EXISTS rating_ledger_organization_id_idx
  ON public.rating_ledger (organization_id);
CREATE INDEX IF NOT EXISTS rating_ledger_discipline_id_idx
  ON public.rating_ledger (discipline_id);
CREATE INDEX IF NOT EXISTS rating_ledger_source_id_idx
  ON public.rating_ledger (source_id);
CREATE INDEX IF NOT EXISTS rating_ledger_org_disc_created_idx
  ON public.rating_ledger (organization_id, discipline_id, created_at DESC);

-- 5c. Academic olympiads & non-1v1 competition placements
CREATE TABLE IF NOT EXISTS public.competition_placements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  placement INTEGER NOT NULL CHECK (placement >= 1),
  score NUMERIC,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, organization_id)
);

CREATE INDEX IF NOT EXISTS competition_placements_tournament_id_idx
  ON public.competition_placements (tournament_id);
CREATE INDEX IF NOT EXISTS competition_placements_organization_id_idx
  ON public.competition_placements (organization_id);
CREATE INDEX IF NOT EXISTS competition_placements_team_id_idx
  ON public.competition_placements (team_id);

-- ============================================================================
-- 6. Restricted Runtime Role Grants (bsl_app_runtime)
-- ============================================================================
GRANT SELECT ON TABLE public.disciplines TO bsl_app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.organization_discipline_ratings,
  public.competition_placements
TO bsl_app_runtime;

-- rating_ledger is strictly append-only (no UPDATE, no DELETE, no TRUNCATE)
REVOKE ALL ON TABLE public.rating_ledger FROM bsl_app_runtime;
GRANT SELECT, INSERT ON TABLE public.rating_ledger TO bsl_app_runtime;

-- ============================================================================
-- 7. Security-Definer RLS Helper Functions & Updated Policies
-- ============================================================================
CREATE OR REPLACE FUNCTION public.bsl_current_organization_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('app.current_organization_id', true), ''),
    NULLIF(current_setting('app.current_bank_id', true), '')
  )::uuid;
$$;

-- Keep legacy alias synchronized for backward compatibility
CREATE OR REPLACE FUNCTION public.bsl_current_bank_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.bsl_current_organization_id();
$$;

CREATE OR REPLACE FUNCTION public.bsl_is_verified_organization(p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations
    WHERE id = p_organization_id AND status = 'VERIFIED'
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_is_verified_bank(p_bank_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.bsl_is_verified_organization(p_bank_id);
$$;

CREATE OR REPLACE FUNCTION public.bsl_team_belongs_to_organization(p_team_id UUID, p_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.teams
    WHERE id = p_team_id AND organization_id = p_organization_id
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_team_belongs_to_bank(p_team_id UUID, p_bank_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.bsl_team_belongs_to_organization(p_team_id, p_bank_id);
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
    LEFT JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE m.id = p_match_id
      AND (
        m.tournament_id IS NULL
        OR t.organizer_id = (SELECT public.bsl_current_user_id())
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_tournament_is_deletable_draft(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tournaments t
    WHERE t.id = p_tournament_id
      AND t.archived_at IS NULL
      AND t.status IN ('UPCOMING', 'REGISTRATION_OPEN')
      AND NOT EXISTS (
        SELECT 1 FROM public.tournament_entries te WHERE te.tournament_id = t.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.matches m WHERE m.tournament_id = t.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.ranking_awards ra WHERE ra.tournament_id = t.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.competition_placements cp WHERE cp.tournament_id = t.id
      )
  );
$$;

GRANT EXECUTE ON FUNCTION
  public.bsl_current_organization_id(),
  public.bsl_is_verified_organization(UUID),
  public.bsl_team_belongs_to_organization(UUID, UUID)
TO bsl_app_runtime;

-- Enable RLS on new tables
ALTER TABLE public.organization_discipline_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rating_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_placements ENABLE ROW LEVEL SECURITY;

-- ORGANIZATIONS (replaces old banks policies using ORG_MANAGER)
DROP POLICY IF EXISTS banks_public_read ON public.organizations;
DROP POLICY IF EXISTS banks_admin_insert ON public.organizations;
DROP POLICY IF EXISTS banks_tenant_write ON public.organizations;
DROP POLICY IF EXISTS banks_admin_delete ON public.organizations;
DROP POLICY IF EXISTS organizations_public_read ON public.organizations;
DROP POLICY IF EXISTS organizations_admin_insert ON public.organizations;
DROP POLICY IF EXISTS organizations_tenant_write ON public.organizations;
DROP POLICY IF EXISTS organizations_admin_delete ON public.organizations;

CREATE POLICY organizations_public_read ON public.organizations
  FOR SELECT
  USING (
    status = 'VERIFIED'
    OR (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM')
    OR id = (SELECT public.bsl_current_organization_id())
  );

CREATE POLICY organizations_admin_insert ON public.organizations
  FOR INSERT
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

CREATE POLICY organizations_tenant_write ON public.organizations
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND id = (SELECT public.bsl_current_organization_id())
      AND status = 'VERIFIED'
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND id = (SELECT public.bsl_current_organization_id())
      AND status = 'VERIFIED'
    )
  );

CREATE POLICY organizations_admin_delete ON public.organizations
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- TEAMS
DROP POLICY IF EXISTS teams_public_read ON public.teams;
DROP POLICY IF EXISTS teams_tenant_insert ON public.teams;
DROP POLICY IF EXISTS teams_tenant_update ON public.teams;
DROP POLICY IF EXISTS teams_tenant_delete ON public.teams;

CREATE POLICY teams_public_read ON public.teams
  FOR SELECT
  USING (
    (SELECT public.bsl_is_verified_organization(organization_id))
    OR (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR organization_id = (SELECT public.bsl_current_organization_id())
  );

CREATE POLICY teams_tenant_insert ON public.teams
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

CREATE POLICY teams_tenant_update ON public.teams
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

CREATE POLICY teams_tenant_delete ON public.teams
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- PLAYERS
DROP POLICY IF EXISTS players_tenant_read ON public.players;
DROP POLICY IF EXISTS players_tenant_insert ON public.players;
DROP POLICY IF EXISTS players_tenant_update ON public.players;
DROP POLICY IF EXISTS players_tenant_delete ON public.players;

CREATE POLICY players_tenant_read ON public.players
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
    )
    OR (
      (SELECT public.bsl_current_role()) = 'GUEST'
      AND (SELECT public.bsl_player_has_public_match_event(id))
    )
  );

CREATE POLICY players_tenant_insert ON public.players
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

CREATE POLICY players_tenant_update ON public.players
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

CREATE POLICY players_tenant_delete ON public.players
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- TEAM ROSTERS
DROP POLICY IF EXISTS team_rosters_tenant_read ON public.team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_insert ON public.team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_update ON public.team_rosters;
DROP POLICY IF EXISTS team_rosters_tenant_delete ON public.team_rosters;

CREATE POLICY team_rosters_tenant_read ON public.team_rosters
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND (SELECT public.bsl_team_belongs_to_organization(team_id, (SELECT public.bsl_current_organization_id())))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'GUEST'
      AND status = 'ACTIVE'
    )
  );

CREATE POLICY team_rosters_tenant_insert ON public.team_rosters
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND (SELECT public.bsl_team_belongs_to_organization(team_id, (SELECT public.bsl_current_organization_id())))
    )
  );

CREATE POLICY team_rosters_tenant_update ON public.team_rosters
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND tournament_id IS NULL
      AND (SELECT public.bsl_team_belongs_to_organization(team_id, (SELECT public.bsl_current_organization_id())))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND tournament_id IS NULL
      AND (SELECT public.bsl_team_belongs_to_organization(team_id, (SELECT public.bsl_current_organization_id())))
    )
  );

CREATE POLICY team_rosters_tenant_delete ON public.team_rosters
  FOR DELETE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND tournament_id IS NOT NULL
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND tournament_id IS NOT NULL
      AND (SELECT public.bsl_team_belongs_to_organization(team_id, (SELECT public.bsl_current_organization_id())))
      AND (SELECT public.bsl_entry_is_unapproved_open(tournament_id, team_id))
    )
  );

-- TOURNAMENT ENTRIES
DROP POLICY IF EXISTS tournament_entries_read ON public.tournament_entries;
DROP POLICY IF EXISTS tournament_entries_insert ON public.tournament_entries;
DROP POLICY IF EXISTS tournament_entries_update ON public.tournament_entries;

CREATE POLICY tournament_entries_read ON public.tournament_entries
  FOR SELECT
  USING (
    status = 'APPROVED'
    OR (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR organization_id = (SELECT public.bsl_current_organization_id())
  );

CREATE POLICY tournament_entries_insert ON public.tournament_entries
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND status = 'PENDING'
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

CREATE POLICY tournament_entries_update ON public.tournament_entries
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND status IN ('PENDING', 'WITHDRAWN')
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND status IN ('PENDING', 'WITHDRAWN')
      AND (SELECT public.bsl_is_verified_organization(organization_id))
    )
  );

-- MATCHES (support standalone matches with nullable tournament_id)
DROP POLICY IF EXISTS matches_write ON public.matches;
CREATE POLICY matches_write ON public.matches
  FOR ALL
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (
        tournament_id IS NULL
        OR (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (
        tournament_id IS NULL
        OR (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  );

-- ORGANIZATION APPLICATIONS
DROP POLICY IF EXISTS bank_applications_admin_only ON public.organization_applications;
DROP POLICY IF EXISTS bank_applications_public_insert ON public.organization_applications;
DROP POLICY IF EXISTS bank_applications_admin_update ON public.organization_applications;
DROP POLICY IF EXISTS organization_applications_admin_only ON public.organization_applications;
DROP POLICY IF EXISTS organization_applications_public_insert ON public.organization_applications;
DROP POLICY IF EXISTS organization_applications_admin_update ON public.organization_applications;

CREATE POLICY organization_applications_admin_only ON public.organization_applications
  FOR SELECT
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

CREATE POLICY organization_applications_public_insert ON public.organization_applications
  FOR INSERT
  WITH CHECK (status = 'PENDING');

CREATE POLICY organization_applications_admin_update ON public.organization_applications
  FOR UPDATE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN')
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- NEW TABLES RLS: organization_discipline_ratings, rating_ledger, competition_placements
DROP POLICY IF EXISTS org_disc_ratings_read ON public.organization_discipline_ratings;
CREATE POLICY org_disc_ratings_read ON public.organization_discipline_ratings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS org_disc_ratings_write ON public.organization_discipline_ratings;
CREATE POLICY org_disc_ratings_write ON public.organization_discipline_ratings
  FOR ALL
  USING ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER'))
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER'));

-- rating_ledger: strictly append-only (SELECT public, INSERT admin/organizer, NO UPDATE/DELETE)
DROP POLICY IF EXISTS rating_ledger_read ON public.rating_ledger;
CREATE POLICY rating_ledger_read ON public.rating_ledger
  FOR SELECT USING (true);

DROP POLICY IF EXISTS rating_ledger_append_insert ON public.rating_ledger;
CREATE POLICY rating_ledger_append_insert ON public.rating_ledger
  FOR INSERT
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER'));

-- competition_placements
DROP POLICY IF EXISTS competition_placements_read ON public.competition_placements;
CREATE POLICY competition_placements_read ON public.competition_placements
  FOR SELECT USING (true);

DROP POLICY IF EXISTS competition_placements_write ON public.competition_placements;
CREATE POLICY competition_placements_write ON public.competition_placements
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
