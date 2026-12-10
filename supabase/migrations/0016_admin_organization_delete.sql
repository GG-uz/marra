-- MARRA: a super administrator can delete an organization with everything that
-- belongs only to it (DELETE /api/admin/banks/[id]). The runtime role already may
-- delete organizations, users, teams, players and matches; two tables were missing:
--   1. match_challenges: no DELETE grant at all. Only SUPER_ADMIN may delete.
--   2. organization_applications: DELETE was granted but no policy allowed it, so
--      the approved application (with the applicant's personal data) would stay.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

GRANT DELETE ON public.match_challenges TO bsl_app_runtime;

DROP POLICY IF EXISTS match_challenges_admin_delete ON public.match_challenges;
CREATE POLICY match_challenges_admin_delete ON public.match_challenges
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

DROP POLICY IF EXISTS organization_applications_admin_delete ON public.organization_applications;
CREATE POLICY organization_applications_admin_delete ON public.organization_applications
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');
