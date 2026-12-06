-- MARRA: open the SCHOOL division.
--   1. tournaments.division may now be SCHOOL (school-only tournaments, own Elo table).
--   2. players.school_class: the pupil's class ("9А"). School players carry only
--      full name + class: no birth year, no HEMIS (enforced in app logic).
--   3. players.guardian_consent_confirmed_at / _by: the school manager confirmed that
--      the school holds the parents' (legal representatives') consent for this pupil.
--      Required for every player of a SCHOOL organization (enforced in app logic).
--   4. organizations.match_photos_consent_at / _by: a SCHOOL opts in to match photos
--      (it confirms it holds the parents' consent). NULL = photos of its matches are
--      not allowed. Universities and companies are not affected.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.tournaments
  DROP CONSTRAINT IF EXISTS tournaments_division_chk;
ALTER TABLE public.tournaments
  ADD CONSTRAINT tournaments_division_chk
  CHECK (division IN ('UNIVERSITY', 'CORPORATE', 'SCHOOL', 'OPEN'));

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS school_class TEXT,
  ADD COLUMN IF NOT EXISTS guardian_consent_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS guardian_consent_confirmed_by UUID
    REFERENCES public.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'players_school_class_len_chk'
  ) THEN
    ALTER TABLE public.players
      ADD CONSTRAINT players_school_class_len_chk
      CHECK (school_class IS NULL OR char_length(school_class) BETWEEN 1 AND 12);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS players_guardian_consent_confirmed_by_idx
  ON public.players (guardian_consent_confirmed_by);

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS match_photos_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS match_photos_consent_by UUID
    REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS organizations_match_photos_consent_by_idx
  ON public.organizations (match_photos_consent_by);
