-- 0020: both teams report the score of a friendly match (PLAN.md 6.46).
--
-- Each side of a friendly (a match outside any tournament) sends its score
-- and a photo. Same score from both -> the match is confirmed. Different
-- scores -> matches.disputed_at is set and MARRA decides: a final score or
-- removing the match. No points while the dispute is open.
--
-- A team sees only its own report until MARRA settles the match, so it cannot
-- copy the other side's score.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS disputed_at TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS public.match_score_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  home_score INTEGER NOT NULL CHECK (home_score BETWEEN 0 AND 99),
  away_score INTEGER NOT NULL CHECK (away_score BETWEEN 0 AND 99),
  photo_url TEXT NULL,
  reported_by UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, organization_id)
);

CREATE INDEX IF NOT EXISTS match_score_reports_org_idx
  ON public.match_score_reports (organization_id);
CREATE INDEX IF NOT EXISTS match_score_reports_reported_by_idx
  ON public.match_score_reports (reported_by);
CREATE INDEX IF NOT EXISTS matches_disputed_at_idx
  ON public.matches (disputed_at)
  WHERE disputed_at IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON public.match_score_reports TO bsl_app_runtime;

ALTER TABLE public.match_score_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS match_score_reports_read ON public.match_score_reports;
CREATE POLICY match_score_reports_read ON public.match_score_reports
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR organization_id = (SELECT public.bsl_current_organization_id())
  );

DROP POLICY IF EXISTS match_score_reports_write ON public.match_score_reports;
CREATE POLICY match_score_reports_write ON public.match_score_reports
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
    )
  );

DROP POLICY IF EXISTS match_score_reports_update ON public.match_score_reports;
CREATE POLICY match_score_reports_update ON public.match_score_reports
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
    )
  );
