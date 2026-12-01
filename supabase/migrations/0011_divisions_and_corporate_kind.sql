-- MARRA: separate competition divisions + bank/company tag for corporate organizations.
--   1. tournaments.division: UNIVERSITY | CORPORATE | OPEN.
--      Only organizations of the matching type may enter a division tournament;
--      OPEN tournaments accept everyone and are never Elo-rated (enforced in app logic).
--      Existing tournaments were all university events, so they default to UNIVERSITY.
--   2. corporate_kind on organizations and organization_applications: BANK | COMPANY
--      (only meaningful for CORPORATE; NULL for universities). Used for filters and display.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS division TEXT NOT NULL DEFAULT 'UNIVERSITY';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tournaments_division_chk'
  ) THEN
    ALTER TABLE public.tournaments
      ADD CONSTRAINT tournaments_division_chk
      CHECK (division IN ('UNIVERSITY', 'CORPORATE', 'OPEN'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS tournaments_division_idx ON public.tournaments (division);

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS corporate_kind TEXT;

ALTER TABLE public.organization_applications
  ADD COLUMN IF NOT EXISTS corporate_kind TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organizations_corporate_kind_chk'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_corporate_kind_chk
      CHECK (corporate_kind IS NULL OR corporate_kind IN ('BANK', 'COMPANY'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_applications_corporate_kind_chk'
  ) THEN
    ALTER TABLE public.organization_applications
      ADD CONSTRAINT organization_applications_corporate_kind_chk
      CHECK (corporate_kind IS NULL OR corporate_kind IN ('BANK', 'COMPANY'));
  END IF;
END $$;
