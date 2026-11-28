-- MARRA v1 Stage 3B: HEMIS Student Verification + University Match Challenges
-- Dual-stack PostgreSQL + PGlite compatible, strict RLS under bsl_app_runtime.

-- 1. HEMIS Student Verification columns on players
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS hemis_student_id TEXT,
  ADD COLUMN IF NOT EXISTS hemis_certificate_url TEXT,
  ADD COLUMN IF NOT EXISTS hemis_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hemis_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'players_hemis_certificate_https_chk'
  ) THEN
    ALTER TABLE public.players
      ADD CONSTRAINT players_hemis_certificate_https_chk
      CHECK (
        hemis_certificate_url IS NULL
        OR hemis_certificate_url LIKE 'https://%'
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS players_hemis_verified_idx
  ON public.players (organization_id, hemis_verified_at)
  WHERE is_active = TRUE;

-- 2. University Match Challenges table
CREATE TABLE IF NOT EXISTS public.match_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.seasons(id) ON DELETE RESTRICT,
  discipline_id UUID NOT NULL REFERENCES public.disciplines(id) ON DELETE RESTRICT,
  challenger_org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  challenger_team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
  opponent_org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  opponent_team_id UUID NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
  is_rated BOOLEAN NOT NULL DEFAULT true,
  proposed_at TIMESTAMPTZ NOT NULL,
  venue TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
  resulting_match_id UUID NULL REFERENCES public.matches(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  responded_by UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (challenger_org_id <> opponent_org_id)
);

CREATE INDEX IF NOT EXISTS idx_match_challenges_challenger_org
  ON public.match_challenges (challenger_org_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_match_challenges_opponent_org
  ON public.match_challenges (opponent_org_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_match_challenges_season_discipline
  ON public.match_challenges (season_id, discipline_id, status);

CREATE INDEX IF NOT EXISTS idx_match_challenges_resulting_match
  ON public.match_challenges (resulting_match_id)
  WHERE resulting_match_id IS NOT NULL;

-- 3. Runtime role privileges & RLS policies on match_challenges
GRANT SELECT, INSERT, UPDATE ON public.match_challenges TO bsl_app_runtime;

ALTER TABLE public.match_challenges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS match_challenges_read ON public.match_challenges;
CREATE POLICY match_challenges_read ON public.match_challenges
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND (
        challenger_org_id = (SELECT public.bsl_current_organization_id())
        OR opponent_org_id = (SELECT public.bsl_current_organization_id())
      )
    )
  );

DROP POLICY IF EXISTS match_challenges_insert ON public.match_challenges;
CREATE POLICY match_challenges_insert ON public.match_challenges
  FOR INSERT
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND challenger_org_id = (SELECT public.bsl_current_organization_id())
      AND challenger_org_id <> opponent_org_id
      AND status = 'PENDING'
      AND opponent_team_id IS NULL
      AND resulting_match_id IS NULL
      AND created_by = (SELECT public.bsl_current_user_id())
      AND (SELECT public.bsl_is_verified_organization(challenger_org_id))
      AND (SELECT public.bsl_is_verified_organization(opponent_org_id))
      AND (SELECT public.bsl_team_belongs_to_organization(challenger_team_id, challenger_org_id))
    )
  );

-- Direct UPDATE for ORG_MANAGER is restricted strictly to PENDING -> CANCELLED (challenger)
-- or PENDING -> DECLINED (opponent) with resulting_match_id IS NULL.
-- Accepting a challenge MUST go through public.bsl_accept_match_challenge().
DROP POLICY IF EXISTS match_challenges_update ON public.match_challenges;
CREATE POLICY match_challenges_update ON public.match_challenges
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND status = 'PENDING'
      AND (
        challenger_org_id = (SELECT public.bsl_current_organization_id())
        OR opponent_org_id = (SELECT public.bsl_current_organization_id())
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND resulting_match_id IS NULL
      AND (
        (
          challenger_org_id = (SELECT public.bsl_current_organization_id())
          AND status = 'CANCELLED'
        )
        OR (
          opponent_org_id = (SELECT public.bsl_current_organization_id())
          AND status = 'DECLINED'
        )
      )
    )
  );

-- 4. SECURITY DEFINER: Atomically accept a PENDING match challenge and spawn a SCHEDULED standalone match
-- Keeps direct write RLS on public.matches 100% closed to ORG_MANAGER (cannot set/confirm scores).
CREATE OR REPLACE FUNCTION public.bsl_accept_match_challenge(
  p_challenge_id UUID,
  p_opponent_team_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role TEXT := public.bsl_current_role();
  v_user_id UUID := public.bsl_current_user_id();
  v_org_id UUID := public.bsl_current_organization_id();
  v_challenge public.match_challenges%ROWTYPE;
  v_opp_team RECORD;
  v_chal_team RECORD;
  v_disc RECORD;
  v_match_id UUID;
  v_notes TEXT;
BEGIN
  IF v_role NOT IN ('ORG_MANAGER', 'SUPER_ADMIN') OR v_user_id IS NULL THEN
    RAISE EXCEPTION 'Only an organization manager or super admin can accept challenges'
      USING ERRCODE = '42501';
  END IF;

  -- Row-level lock prevents race conditions / duplicate standalone matches
  SELECT * INTO v_challenge
  FROM public.match_challenges
  WHERE id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Match challenge not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_challenge.status <> 'PENDING' OR v_challenge.resulting_match_id IS NOT NULL THEN
    RAISE EXCEPTION 'Challenge is no longer pending' USING ERRCODE = 'P0001';
  END IF;

  IF v_role = 'ORG_MANAGER' AND (v_org_id IS NULL OR v_org_id <> v_challenge.opponent_org_id) THEN
    RAISE EXCEPTION 'Only the challenged organization can accept this challenge'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.bsl_is_verified_organization(v_challenge.challenger_org_id)
     OR NOT public.bsl_is_verified_organization(v_challenge.opponent_org_id) THEN
    RAISE EXCEPTION 'Both participating organizations must be verified'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, category, default_scoring_mode, is_active
  INTO v_disc
  FROM public.disciplines
  WHERE id = v_challenge.discipline_id;

  IF NOT FOUND OR NOT v_disc.is_active OR v_disc.category <> 'SPORTS' OR v_disc.default_scoring_mode <> 'ELO' THEN
    RAISE EXCEPTION 'Match challenges are only allowed for active SPORTS ELO disciplines'
      USING ERRCODE = '22023';
  END IF;

  -- Verify opponent_team_id belongs to opponent_org_id, is active, and matches challenge.discipline_id
  SELECT id, organization_id, discipline_id, is_active
  INTO v_opp_team
  FROM public.teams
  WHERE id = p_opponent_team_id;

  IF NOT FOUND OR NOT v_opp_team.is_active THEN
    RAISE EXCEPTION 'Selected opponent team must exist and be active'
      USING ERRCODE = '22023';
  END IF;

  IF v_opp_team.organization_id <> v_challenge.opponent_org_id THEN
    RAISE EXCEPTION 'Selected team does not belong to the challenged organization'
      USING ERRCODE = '42501';
  END IF;

  IF v_opp_team.discipline_id <> v_challenge.discipline_id THEN
    RAISE EXCEPTION 'Selected team does not match the challenge discipline'
      USING ERRCODE = '22023';
  END IF;

  IF p_opponent_team_id = v_challenge.challenger_team_id THEN
    RAISE EXCEPTION 'Challenger and opponent teams must be different'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, organization_id, discipline_id, is_active
  INTO v_chal_team
  FROM public.teams
  WHERE id = v_challenge.challenger_team_id;

  IF NOT FOUND
     OR NOT v_chal_team.is_active
     OR v_chal_team.organization_id <> v_challenge.challenger_org_id
     OR v_chal_team.discipline_id <> v_challenge.discipline_id THEN
    RAISE EXCEPTION 'Challenger team is no longer active or eligible'
      USING ERRCODE = '22023';
  END IF;

  v_notes := NULLIF(
    trim(
      concat_ws(
        ' | ',
        CASE WHEN v_challenge.venue IS NOT NULL AND length(trim(v_challenge.venue)) > 0
             THEN 'Venue: ' || trim(v_challenge.venue)
             ELSE NULL END,
        NULLIF(trim(COALESCE(v_challenge.note, '')), '')
      )
    ),
    ''
  );

  INSERT INTO public.matches (
    tournament_id,
    discipline_id,
    season_id,
    stage,
    match_type,
    is_rated,
    round_name,
    match_number,
    home_team_id,
    away_team_id,
    venue_id,
    scheduled_at,
    status,
    home_score,
    away_score,
    result_confirmed_at,
    notes
  )
  VALUES (
    NULL,
    v_challenge.discipline_id,
    v_challenge.season_id,
    'GROUP',
    'FRIENDLY',
    v_challenge.is_rated,
    'Challenge Match',
    1,
    v_challenge.challenger_team_id,
    p_opponent_team_id,
    NULL,
    v_challenge.proposed_at,
    'SCHEDULED',
    NULL,
    NULL,
    NULL,
    v_notes
  )
  RETURNING id INTO v_match_id;

  UPDATE public.match_challenges
  SET status = 'ACCEPTED',
      opponent_team_id = p_opponent_team_id,
      resulting_match_id = v_match_id,
      responded_by = v_user_id,
      updated_at = now()
  WHERE id = v_challenge.id;

  RETURN v_match_id;
END;
$$;

REVOKE ALL ON FUNCTION public.bsl_accept_match_challenge(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bsl_accept_match_challenge(UUID, UUID) TO bsl_app_runtime;

-- 5. SECURITY DEFINER: Allow ORGANIZER / SUPER_ADMIN to verify or revoke a player's HEMIS certificate
-- Keeps players_tenant_update strictly scoped so ORGANIZER cannot alter player identity/org fields.
CREATE OR REPLACE FUNCTION public.bsl_set_player_hemis_verification(
  p_player_id UUID,
  p_verified BOOLEAN
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role TEXT := public.bsl_current_role();
  v_user_id UUID := public.bsl_current_user_id();
  v_player RECORD;
  v_verified_at TIMESTAMPTZ;
BEGIN
  IF v_role NOT IN ('ORGANIZER', 'SUPER_ADMIN') OR v_user_id IS NULL THEN
    RAISE EXCEPTION 'Only an organizer or super administrator can verify HEMIS status'
      USING ERRCODE = '42501';
  END IF;

  SELECT id, hemis_student_id, hemis_certificate_url, is_active
  INTO v_player
  FROM public.players
  WHERE id = p_player_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_verified
     AND v_player.hemis_certificate_url IS NULL
     AND v_player.hemis_student_id IS NULL THEN
    RAISE EXCEPTION 'Player has no HEMIS ID or certificate URL to verify'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.players
  SET hemis_verified_at = CASE WHEN p_verified THEN now() ELSE NULL END,
      hemis_verified_by = CASE WHEN p_verified THEN v_user_id ELSE NULL END,
      updated_at = now()
  WHERE id = p_player_id
  RETURNING hemis_verified_at INTO v_verified_at;

  RETURN v_verified_at;
END;
$$;

REVOKE ALL ON FUNCTION public.bsl_set_player_hemis_verification(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bsl_set_player_hemis_verification(UUID, BOOLEAN) TO bsl_app_runtime;
