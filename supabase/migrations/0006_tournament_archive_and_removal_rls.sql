-- Bank Sports League (BSL) — Migration 0006
-- 1. Non-destructive tournament archival columns (preserves status, matches, scores, rankings & audit history)
-- 2. Strict PostgreSQL RLS delete policies for:
--    - clean draft tournaments (0 entries, 0 matches, 0 ranking awards; SUPER_ADMIN or assigned ORGANIZER)
--    - tournament entries removal (open non-archived tournaments; SUPER_ADMIN or assigned ORGANIZER)
--    - tournament-scoped roster participant removal (open non-archived tournaments; SUPER_ADMIN or assigned ORGANIZER,
--      preserving existing BANK_MANAGER WITHDRAWN + REGISTRATION_OPEN scope from migration 0005)

ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archive_reason TEXT;

CREATE INDEX IF NOT EXISTS tournaments_archived_at_idx
  ON tournaments (archived_at)
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS tournaments_archived_by_idx
  ON tournaments (archived_by);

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
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_tournament_is_open_for_roster_edit(p_tournament_id UUID)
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
      AND t.status NOT IN ('COMPLETED', 'CANCELLED')
  );
$$;

GRANT EXECUTE ON FUNCTION
  public.bsl_tournament_is_deletable_draft(UUID),
  public.bsl_tournament_is_open_for_roster_edit(UUID)
TO bsl_app_runtime;

-- Clean draft tournament deletion (SUPER_ADMIN or assigned ORGANIZER ONLY; blocked if any entries/matches/awards exist)
DROP POLICY IF EXISTS tournaments_organizer_delete ON tournaments;
CREATE POLICY tournaments_organizer_delete ON tournaments
  FOR DELETE
  USING (
    (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND organizer_id = (SELECT public.bsl_current_user_id())
      )
    )
    AND (SELECT public.bsl_tournament_is_deletable_draft(id))
  );

-- Tournament team entry removal (SUPER_ADMIN or assigned ORGANIZER ONLY, on non-closed non-archived tournaments)
DROP POLICY IF EXISTS tournament_entries_delete ON tournament_entries;
CREATE POLICY tournament_entries_delete ON tournament_entries
  FOR DELETE
  USING (
    (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
    AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
  );

-- Tournament-scoped roster deletion:
-- - SUPER_ADMIN: full access
-- - Assigned ORGANIZER: ONLY tournament-scoped rows (tournament_id IS NOT NULL) in own non-closed non-archived tournaments
-- - Verified BANK_MANAGER: strictly preserves migration 0005 rule (own bank, WITHDRAWN entry in REGISTRATION_OPEN tournament)
DROP POLICY IF EXISTS team_rosters_tenant_delete ON team_rosters;
CREATE POLICY team_rosters_tenant_delete ON team_rosters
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
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND tournament_id IS NOT NULL
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
      AND (SELECT public.bsl_entry_is_unapproved_open(tournament_id, team_id))
    )
  );
