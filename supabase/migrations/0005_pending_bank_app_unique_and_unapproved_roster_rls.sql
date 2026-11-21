-- Bank Sports League (BSL) — Migration 0005
-- 1. Enforce unique PENDING bank verification application per normalized applicant email
-- 2. Allow verified BANK_MANAGER to cleanly replace a WITHDRAWN tournament roster
--    snapshot ONLY while the entry is WITHDRAWN and the tournament is REGISTRATION_OPEN,
--    preserving strict immutability of PENDING/APPROVED/historical tournament rosters at the RLS layer.

CREATE UNIQUE INDEX IF NOT EXISTS bank_applications_pending_email_unique_idx
  ON bank_applications (LOWER(applicant_email))
  WHERE status = 'PENDING';

CREATE OR REPLACE FUNCTION public.bsl_entry_is_unapproved_open(
  p_tournament_id UUID,
  p_team_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tournament_entries te
    JOIN public.tournaments t ON t.id = te.tournament_id
    WHERE te.tournament_id = p_tournament_id
      AND te.team_id = p_team_id
      AND te.status = 'WITHDRAWN'
      AND t.status = 'REGISTRATION_OPEN'
  );
$$;

GRANT EXECUTE ON FUNCTION public.bsl_entry_is_unapproved_open(UUID, UUID)
  TO bsl_app_runtime;

DROP POLICY IF EXISTS team_rosters_tenant_delete ON team_rosters;
CREATE POLICY team_rosters_tenant_delete ON team_rosters
  FOR DELETE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'BANK_MANAGER'
      AND tournament_id IS NOT NULL
      AND (SELECT public.bsl_team_belongs_to_bank(team_id, (SELECT public.bsl_current_bank_id())))
      AND (SELECT public.bsl_entry_is_unapproved_open(tournament_id, team_id))
    )
  );
