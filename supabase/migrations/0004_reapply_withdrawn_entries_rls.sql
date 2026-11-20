-- Bank Sports League (BSL) — Migration 0004
-- Allow verified BANK_MANAGER to withdraw own PENDING entry AND re-submit own WITHDRAWN entry
-- back to PENDING while registration is open, while still strictly blocking APPROVED/REJECTED
-- self-transitions at the PostgreSQL RLS layer.

DROP POLICY IF EXISTS tournament_entries_update ON tournament_entries;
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
      AND status IN ('PENDING', 'WITHDRAWN')
      AND (SELECT public.bsl_is_verified_bank(bank_id))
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
      AND status IN ('PENDING', 'WITHDRAWN')
      AND (SELECT public.bsl_is_verified_bank(bank_id))
    )
  );
