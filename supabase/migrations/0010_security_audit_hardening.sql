-- MARRA v1 — Migration 0010: Security Audit Hardening
-- Dual-stack PostgreSQL + PGlite compatible, strict RLS under bsl_app_runtime.
--
-- Covers:
--   1. Row-Level Security on users, user_sessions, seasons, and venues (closing direct DML gaps).
--   2. Safe SECURITY DEFINER helpers for public staff display names & uniform anti-enumeration email check.
--   3. Archived-tournament & verified-organization write guards across tournament_entries, groups,
--      group_memberships, matches, match_events, competition_placements, and match_challenges.
--   4. Hard DB invariants: stage = 'QUALIFICATION' -> is_rated = FALSE, unique placement ranks per
--      competition, idempotent rating_ledger index, and composite delta-lookup index.
--   5. Active-season check in bsl_accept_match_challenge & active-player check in bsl_set_player_hemis_verification.

-- ============================================================================
-- 1. Security-Definer Helper Functions (search_path locked to '')
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bsl_get_public_staff_name(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT u.full_name
  FROM public.users u
  JOIN public.roles r ON r.id = u.role_id
  WHERE u.id = p_user_id
    AND r.code IN ('ORGANIZER', 'SUPER_ADMIN')
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.bsl_email_unavailable_for_application(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users WHERE LOWER(email) = LOWER(p_email)
  ) OR EXISTS (
    SELECT 1 FROM public.organization_applications
    WHERE LOWER(applicant_email) = LOWER(p_email) AND status = 'PENDING'
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_tournament_is_not_archived(p_tournament_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tournaments t
    WHERE t.id = p_tournament_id
      AND t.archived_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.bsl_match_tournament_is_not_archived(p_match_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.matches m
    LEFT JOIN public.tournaments t ON t.id = m.tournament_id
    WHERE m.id = p_match_id
      AND (m.tournament_id IS NULL OR t.archived_at IS NULL)
  );
$$;

REVOKE ALL ON FUNCTION public.bsl_get_public_staff_name(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bsl_email_unavailable_for_application(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bsl_tournament_is_not_archived(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bsl_match_tournament_is_not_archived(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.bsl_get_public_staff_name(UUID),
  public.bsl_email_unavailable_for_application(TEXT),
  public.bsl_tournament_is_not_archived(UUID),
  public.bsl_match_tournament_is_not_archived(UUID)
TO bsl_app_runtime;

-- ============================================================================
-- 2. Enable RLS on users, user_sessions, seasons, and venues
-- ============================================================================

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_sessions_system_all ON public.user_sessions;
CREATE POLICY user_sessions_system_all ON public.user_sessions
  FOR ALL
  USING ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'))
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'));

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_read ON public.users;
DROP POLICY IF EXISTS users_write_insert ON public.users;
DROP POLICY IF EXISTS users_write_update ON public.users;
DROP POLICY IF EXISTS users_write_delete ON public.users;

CREATE POLICY users_read ON public.users
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM')
    OR id = (SELECT public.bsl_current_user_id())
  );

CREATE POLICY users_write_insert ON public.users
  FOR INSERT
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'));

CREATE POLICY users_write_update ON public.users
  FOR UPDATE
  USING ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'))
  WITH CHECK ((SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'AUTH_SYSTEM'));

CREATE POLICY users_write_delete ON public.users
  FOR DELETE
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS seasons_public_read ON public.seasons;
DROP POLICY IF EXISTS seasons_admin_write ON public.seasons;

CREATE POLICY seasons_public_read ON public.seasons
  FOR SELECT USING (true);

CREATE POLICY seasons_admin_write ON public.seasons
  FOR ALL
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN')
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS venues_public_read ON public.venues;
DROP POLICY IF EXISTS venues_admin_write ON public.venues;

CREATE POLICY venues_public_read ON public.venues
  FOR SELECT USING (true);

CREATE POLICY venues_admin_write ON public.venues
  FOR ALL
  USING ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN')
  WITH CHECK ((SELECT public.bsl_current_role()) = 'SUPER_ADMIN');

-- ============================================================================
-- 3. Tighten Existing RLS Policies (Verified Org + Unarchived Tournament Guards)
-- ============================================================================

-- 3a. tournament_entries: block approving suspended orgs & block mutating archived tournaments
DROP POLICY IF EXISTS tournament_entries_insert ON public.tournament_entries;
CREATE POLICY tournament_entries_insert ON public.tournament_entries
  FOR INSERT
  WITH CHECK (
    (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      AND (SELECT public.bsl_tournament_is_not_archived(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND status = 'PENDING'
      AND (SELECT public.bsl_is_verified_organization(organization_id))
      AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    )
  );

DROP POLICY IF EXISTS tournament_entries_update ON public.tournament_entries;
CREATE POLICY tournament_entries_update ON public.tournament_entries
  FOR UPDATE
  USING (
    (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      AND (SELECT public.bsl_tournament_is_not_archived(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORGANIZER'
      AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    )
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND organization_id = (SELECT public.bsl_current_organization_id())
      AND status IN ('PENDING', 'WITHDRAWN')
      AND (SELECT public.bsl_is_verified_organization(organization_id))
      AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    )
  )
  WITH CHECK (
    (
      (
        (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
        AND (SELECT public.bsl_tournament_is_not_archived(tournament_id))
      )
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
        AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
      )
      OR (
        (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
        AND organization_id = (SELECT public.bsl_current_organization_id())
        AND status IN ('PENDING', 'WITHDRAWN')
        AND (SELECT public.bsl_is_verified_organization(organization_id))
        AND (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
      )
    )
    AND (status <> 'APPROVED' OR (SELECT public.bsl_is_verified_organization(organization_id)))
  );

-- 3b. tournament_groups, group_memberships, matches, match_events, competition_placements: freeze archived tournaments
DROP POLICY IF EXISTS tournament_groups_write ON public.tournament_groups;
CREATE POLICY tournament_groups_write ON public.tournament_groups
  FOR ALL
  USING (
    (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  );

DROP POLICY IF EXISTS group_memberships_write ON public.group_memberships;
CREATE POLICY group_memberships_write ON public.group_memberships
  FOR ALL
  USING (
    (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_tournament_is_open_for_roster_edit(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  );

DROP POLICY IF EXISTS matches_write ON public.matches;
CREATE POLICY matches_write ON public.matches
  FOR ALL
  USING (
    (tournament_id IS NULL OR (SELECT public.bsl_tournament_is_not_archived(tournament_id)))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (
          tournament_id IS NULL
          OR (SELECT public.bsl_is_tournament_organizer(tournament_id))
        )
      )
    )
  )
  WITH CHECK (
    (tournament_id IS NULL OR (SELECT public.bsl_tournament_is_not_archived(tournament_id)))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (
          tournament_id IS NULL
          OR (SELECT public.bsl_is_tournament_organizer(tournament_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS match_events_write ON public.match_events;
CREATE POLICY match_events_write ON public.match_events
  FOR ALL
  USING (
    (SELECT public.bsl_match_tournament_is_not_archived(match_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_match_organizer(match_id))
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_match_tournament_is_not_archived(match_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_match_organizer(match_id))
      )
    )
  );

DROP POLICY IF EXISTS competition_placements_write ON public.competition_placements;
CREATE POLICY competition_placements_write ON public.competition_placements
  FOR ALL
  USING (
    (SELECT public.bsl_tournament_is_not_archived(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  )
  WITH CHECK (
    (SELECT public.bsl_tournament_is_not_archived(tournament_id))
    AND (
      (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
      OR (
        (SELECT public.bsl_current_role()) = 'ORGANIZER'
        AND (SELECT public.bsl_is_tournament_organizer(tournament_id))
      )
    )
  );

-- 3c. match_challenges: enforce verified organization status on read and update
DROP POLICY IF EXISTS match_challenges_read ON public.match_challenges;
CREATE POLICY match_challenges_read ON public.match_challenges
  FOR SELECT
  USING (
    (SELECT public.bsl_current_role()) IN ('SUPER_ADMIN', 'ORGANIZER')
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND (SELECT public.bsl_is_verified_organization((SELECT public.bsl_current_organization_id())))
      AND (
        challenger_org_id = (SELECT public.bsl_current_organization_id())
        OR opponent_org_id = (SELECT public.bsl_current_organization_id())
      )
    )
  );

DROP POLICY IF EXISTS match_challenges_update ON public.match_challenges;
CREATE POLICY match_challenges_update ON public.match_challenges
  FOR UPDATE
  USING (
    (SELECT public.bsl_current_role()) = 'SUPER_ADMIN'
    OR (
      (SELECT public.bsl_current_role()) = 'ORG_MANAGER'
      AND status = 'PENDING'
      AND (SELECT public.bsl_is_verified_organization((SELECT public.bsl_current_organization_id())))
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
      AND (SELECT public.bsl_is_verified_organization((SELECT public.bsl_current_organization_id())))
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

-- ============================================================================
-- 4. Schema Constraints & Indexes (Idempotency, Unrated Qualification, Ranks, Perf)
-- ============================================================================

-- Backfill any inconsistent QUALIFICATION stage row before tightening constraint
UPDATE public.matches
SET is_rated = FALSE,
    match_type = 'QUALIFICATION'
WHERE stage = 'QUALIFICATION' AND (is_rated = TRUE OR match_type <> 'QUALIFICATION');

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_qualification_unrated_check;

ALTER TABLE public.matches
  ADD CONSTRAINT matches_qualification_unrated_check
  CHECK ((match_type <> 'QUALIFICATION' AND stage <> 'QUALIFICATION') OR is_rated = FALSE);

-- Prevent duplicate placement ranks within the same academic/Non-ELO competition
CREATE UNIQUE INDEX IF NOT EXISTS competition_placements_unique_rank_idx
  ON public.competition_placements (tournament_id, placement);

-- Idempotent uniqueness guard against concurrent double-rating on the same source event
CREATE UNIQUE INDEX IF NOT EXISTS rating_ledger_unique_source_org_disc_idx
  ON public.rating_ledger (source_type, source_id, organization_id, discipline_id)
  WHERE source_id IS NOT NULL
    AND source_type IN ('ELO_MATCH', 'NON_ELO_TOURNAMENT', 'SEASON_RESET');

-- Composite index accelerating DISTINCT ON (rl.organization_id) delta lookups in getMarraRankings
CREATE INDEX IF NOT EXISTS rating_ledger_season_org_created_idx
  ON public.rating_ledger (season_id, organization_id, created_at DESC);

-- ============================================================================
-- 5. Hardened SECURITY DEFINER Functions (Active Season & Active Player Checks)
-- ============================================================================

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
  v_season_active BOOLEAN;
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

  SELECT is_active INTO v_season_active
  FROM public.seasons
  WHERE id = v_challenge.season_id;

  IF NOT FOUND OR NOT v_season_active THEN
    RAISE EXCEPTION 'Challenge belongs to a closed season and can no longer be accepted'
      USING ERRCODE = 'P0001';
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

  IF NOT v_player.is_active THEN
    RAISE EXCEPTION 'Cannot change HEMIS verification for an archived player'
      USING ERRCODE = 'P0001';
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
