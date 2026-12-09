-- MARRA: the applicant must prove they own the email of an organization application
-- before an admin can approve it (stops account pre-hijacking: someone applying with
-- another person's email and getting a manager account under it).
--   1. organization_applications.email_confirm_token_hash / _expires_at: one-time link
--      sent to the applicant (only the SHA-256 hash is stored).
--   2. organization_applications.email_confirmed_at: set when the link is opened.
--      Approval is refused while it is NULL (enforced in app logic).
--   3. bsl_confirm_application_email(token_hash): SECURITY DEFINER, because guests may
--      not read or update applications under RLS. Returns
--      'confirmed' | 'already' | 'expired' | 'invalid'.
-- Applications already pending stay unconfirmed: the admin re-sends them a link.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.organization_applications
  ADD COLUMN IF NOT EXISTS email_confirm_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS email_confirm_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS email_confirmed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS organization_applications_email_confirm_token_idx
  ON public.organization_applications (email_confirm_token_hash)
  WHERE email_confirm_token_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.bsl_confirm_application_email(p_token_hash TEXT)
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id UUID;
  v_status TEXT;
  v_expires TIMESTAMPTZ;
  v_confirmed TIMESTAMPTZ;
BEGIN
  IF p_token_hash IS NULL OR length(p_token_hash) < 32 THEN
    RETURN 'invalid';
  END IF;

  SELECT id, status, email_confirm_expires_at, email_confirmed_at
    INTO v_id, v_status, v_expires, v_confirmed
  FROM public.organization_applications
  WHERE email_confirm_token_hash = p_token_hash
  FOR UPDATE;

  IF v_id IS NULL THEN
    RETURN 'invalid';
  END IF;
  IF v_confirmed IS NOT NULL THEN
    RETURN 'already';
  END IF;
  IF v_status <> 'PENDING' THEN
    RETURN 'invalid';
  END IF;
  IF v_expires IS NULL OR v_expires <= NOW() THEN
    RETURN 'expired';
  END IF;

  UPDATE public.organization_applications
  SET email_confirmed_at = NOW(), updated_at = NOW()
  WHERE id = v_id;

  RETURN 'confirmed';
END;
$$;

REVOKE ALL ON FUNCTION public.bsl_confirm_application_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bsl_confirm_application_email(TEXT) TO bsl_app_runtime;
