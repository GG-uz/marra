-- MARRA: real sponsor block on tournaments + optional photos on matches.
--   1. tournaments.sponsor_* : one sponsor per tournament ("Cup supported by X").
--      Set only by SUPER_ADMIN for a real, contracted sponsor (enforced in app logic).
--   2. match_photos: up to 3 photos per match (enforced in app logic), uploaded by
--      SUPER_ADMIN or the match's tournament organizer; publicly readable.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent, preserves bsl_app_runtime RLS.

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS sponsor_name TEXT,
  ADD COLUMN IF NOT EXISTS sponsor_url TEXT,
  ADD COLUMN IF NOT EXISTS sponsor_logo_url TEXT;

CREATE TABLE IF NOT EXISTS public.match_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS match_photos_match_id_idx
  ON public.match_photos (match_id, created_at);
CREATE INDEX IF NOT EXISTS match_photos_uploaded_by_idx
  ON public.match_photos (uploaded_by);

GRANT SELECT, INSERT, DELETE ON public.match_photos TO bsl_app_runtime;

ALTER TABLE public.match_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS match_photos_read ON public.match_photos;
CREATE POLICY match_photos_read ON public.match_photos FOR SELECT USING (true);

DROP POLICY IF EXISTS match_photos_insert ON public.match_photos;
CREATE POLICY match_photos_insert ON public.match_photos
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_match_organizer(match_id))
    )
  );

DROP POLICY IF EXISTS match_photos_delete ON public.match_photos;
CREATE POLICY match_photos_delete ON public.match_photos
  FOR DELETE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_match_organizer(match_id))
    )
  );
