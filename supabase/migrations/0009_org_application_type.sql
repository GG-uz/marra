-- MARRA v1: Add organization_type to organization_applications so universities,
-- corporate/bank organizations, and schools register with their exact division type.
-- Dual-stack PostgreSQL + PGlite compatible, preserves bsl_app_runtime RLS.

ALTER TABLE public.organization_applications
  ADD COLUMN IF NOT EXISTS organization_type TEXT NOT NULL DEFAULT 'UNIVERSITY';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organization_applications_type_chk'
  ) THEN
    ALTER TABLE public.organization_applications
      ADD CONSTRAINT organization_applications_type_chk
      CHECK (organization_type IN ('UNIVERSITY', 'CORPORATE', 'SCHOOL'));
  END IF;
END $$;
