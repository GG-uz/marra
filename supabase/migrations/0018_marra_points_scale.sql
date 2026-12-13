-- 0018: MARRA points scale (owner decisions, PLAN.md 6.12-6.16.1).
--
-- Replaces the Elo numbers (start 1000) with accumulative MARRA points
-- (start 2000). Matches already played stay and are re-scored, oldest first,
-- with the new rules, so the order of places is kept and every team that
-- played shows "2000 and something".
--
-- marra_match_points() mirrors matchPoints() in src/lib/domain/elo-engine.ts;
-- tests/integration/points-scale-migration.test.ts checks they agree.
--
-- The old numbers are kept in meta_json.legacy of every re-scored ledger row.
-- Safe to run twice: a second run re-scores from the same matches and gets
-- the same result.

ALTER TABLE public.organization_discipline_ratings
  ALTER COLUMN rating_m SET DEFAULT 2000,
  ALTER COLUMN peak_rating_m SET DEFAULT 2000;

CREATE OR REPLACE FUNCTION public.marra_match_points(
  self_rating integer,
  opponent_rating integer,
  result text
) RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  expected double precision;
  strength double precision;
  slowdown double precision := 1;
  base double precision;
BEGIN
  expected := 1 / (1 + power(10::double precision, (opponent_rating - self_rating) / 4000.0));
  IF result = 'LOSS' THEN
    strength := LEAST(5.0 / 4, GREATEST(5.0 / 12, 2 * expected));
    RETURN -round((150 * strength)::numeric)::integer;
  END IF;
  strength := LEAST(5.0 / 4, GREATEST(5.0 / 12, 2 * (1 - expected)));
  IF self_rating > 9000 THEN slowdown := 0.1;
  ELSIF self_rating > 7000 THEN slowdown := 1.0 / 3;
  ELSIF self_rating > 4000 THEN slowdown := 0.6;
  END IF;
  base := CASE WHEN result = 'WIN' THEN 300 ELSE 80 END;
  RETURN round((base * strength * slowdown)::numeric)::integer;
END;
$$;

DO $$
DECLARE
  r RECORD;
  h RECORD;
  a RECORD;
  outcome text;
  home_before integer;
  away_before integer;
  home_after integer;
  away_after integer;
  cur_before integer;
  cur_after integer;
  paired boolean;
BEGIN
  CREATE TEMP TABLE _marra_cur (
    season_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    discipline_id uuid NOT NULL,
    rating integer NOT NULL,
    peak integer NOT NULL,
    PRIMARY KEY (season_id, organization_id, discipline_id)
  ) ON COMMIT DROP;
  CREATE TEMP TABLE _marra_last (
    organization_id uuid NOT NULL,
    discipline_id uuid NOT NULL,
    rating integer NOT NULL,
    PRIMARY KEY (organization_id, discipline_id)
  ) ON COMMIT DROP;
  CREATE TEMP TABLE _marra_done (id uuid PRIMARY KEY) ON COMMIT DROP;

  FOR r IN
    SELECT * FROM public.rating_ledger ORDER BY created_at ASC, id ASC
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM _marra_done WHERE id = r.id);
    paired := FALSE;

    IF r.source_type = 'ELO_MATCH' AND r.source_id IS NOT NULL
       AND r.meta_json->>'side' IN ('HOME', 'AWAY') THEN
      SELECT * INTO h FROM public.rating_ledger
       WHERE source_type = 'ELO_MATCH' AND source_id = r.source_id
         AND discipline_id = r.discipline_id AND meta_json->>'side' = 'HOME';
      SELECT * INTO a FROM public.rating_ledger
       WHERE source_type = 'ELO_MATCH' AND source_id = r.source_id
         AND discipline_id = r.discipline_id AND meta_json->>'side' = 'AWAY';
      paired := h.id IS NOT NULL AND a.id IS NOT NULL;
    END IF;
    IF paired THEN

      -- The latest result counts (a score correction may have flipped it).
      SELECT COALESCE(
        (SELECT meta_json->>'outcome' FROM public.rating_ledger
          WHERE source_type = 'MANUAL_ADJUSTMENT' AND source_id = r.source_id
            AND discipline_id = r.discipline_id
            AND meta_json->>'reason' = 'MATCH_RESULT_CORRECTION'
          ORDER BY created_at DESC, id DESC LIMIT 1),
        h.meta_json->>'outcome'
      ) INTO outcome;

      home_before := COALESCE((SELECT rating FROM _marra_cur
        WHERE season_id = h.season_id AND organization_id = h.organization_id
          AND discipline_id = h.discipline_id), 2000);
      away_before := COALESCE((SELECT rating FROM _marra_cur
        WHERE season_id = a.season_id AND organization_id = a.organization_id
          AND discipline_id = a.discipline_id), 2000);

      home_after := GREATEST(1000, home_before + public.marra_match_points(home_before, away_before,
        CASE outcome WHEN 'HOME_WIN' THEN 'WIN' WHEN 'DRAW' THEN 'DRAW' ELSE 'LOSS' END));
      away_after := GREATEST(1000, away_before + public.marra_match_points(away_before, home_before,
        CASE outcome WHEN 'AWAY_WIN' THEN 'WIN' WHEN 'DRAW' THEN 'DRAW' ELSE 'LOSS' END));

      UPDATE public.rating_ledger
         SET meta_json = meta_json || jsonb_build_object('kFactor', 300, 'legacy',
               COALESCE(meta_json->'legacy', jsonb_build_object(
                 'ratingBefore', rating_before, 'delta', delta, 'ratingAfter', rating_after))),
             rating_before = home_before,
             delta = home_after - home_before,
             rating_after = home_after
       WHERE id = h.id;
      UPDATE public.rating_ledger
         SET meta_json = meta_json || jsonb_build_object('kFactor', 300, 'legacy',
               COALESCE(meta_json->'legacy', jsonb_build_object(
                 'ratingBefore', rating_before, 'delta', delta, 'ratingAfter', rating_after))),
             rating_before = away_before,
             delta = away_after - away_before,
             rating_after = away_after
       WHERE id = a.id;

      INSERT INTO _marra_cur VALUES (h.season_id, h.organization_id, h.discipline_id, home_after, GREATEST(2000, home_after))
        ON CONFLICT (season_id, organization_id, discipline_id)
        DO UPDATE SET rating = EXCLUDED.rating, peak = GREATEST(_marra_cur.peak, EXCLUDED.rating);
      INSERT INTO _marra_cur VALUES (a.season_id, a.organization_id, a.discipline_id, away_after, GREATEST(2000, away_after))
        ON CONFLICT (season_id, organization_id, discipline_id)
        DO UPDATE SET rating = EXCLUDED.rating, peak = GREATEST(_marra_cur.peak, EXCLUDED.rating);
      INSERT INTO _marra_last VALUES (h.organization_id, h.discipline_id, home_after)
        ON CONFLICT (organization_id, discipline_id) DO UPDATE SET rating = EXCLUDED.rating;
      INSERT INTO _marra_last VALUES (a.organization_id, a.discipline_id, away_after)
        ON CONFLICT (organization_id, discipline_id) DO UPDATE SET rating = EXCLUDED.rating;
      INSERT INTO _marra_done VALUES (h.id), (a.id);
      CONTINUE;
    END IF;

    IF r.source_type = 'SEASON_RESET' THEN
      -- Carry over the previous season's points: 15% above 2000 burns.
      cur_before := COALESCE((SELECT rating FROM _marra_last
        WHERE organization_id = r.organization_id AND discipline_id = r.discipline_id), 2000);
      cur_after := CASE WHEN cur_before <= 2000 THEN GREATEST(1000, cur_before)
                        ELSE round((2000 + (cur_before - 2000) * 0.85)::numeric)::integer END;
    ELSE
      cur_before := COALESCE((SELECT rating FROM _marra_cur
        WHERE season_id = r.season_id AND organization_id = r.organization_id
          AND discipline_id = r.discipline_id), 2000);
      IF r.source_type = 'MANUAL_ADJUSTMENT'
         AND r.meta_json->>'reason' = 'MATCH_RESULT_CORRECTION' THEN
        -- Already folded into the match's own row above.
        cur_after := cur_before;
      ELSE
        -- Placement points, manual adjustments and match rows without a
        -- HOME/AWAY pair (demo seed) keep their size.
        cur_after := GREATEST(1000, cur_before + r.delta);
      END IF;
    END IF;

    UPDATE public.rating_ledger
       SET meta_json = meta_json || jsonb_build_object('legacy',
             COALESCE(meta_json->'legacy', jsonb_build_object(
               'ratingBefore', rating_before, 'delta', delta, 'ratingAfter', rating_after))),
           rating_before = cur_before,
           delta = cur_after - cur_before,
           rating_after = cur_after
     WHERE id = r.id;

    INSERT INTO _marra_cur VALUES (r.season_id, r.organization_id, r.discipline_id, cur_after, GREATEST(2000, cur_after))
      ON CONFLICT (season_id, organization_id, discipline_id)
      DO UPDATE SET rating = EXCLUDED.rating, peak = GREATEST(_marra_cur.peak, EXCLUDED.rating);
    INSERT INTO _marra_last VALUES (r.organization_id, r.discipline_id, cur_after)
      ON CONFLICT (organization_id, discipline_id) DO UPDATE SET rating = EXCLUDED.rating;
    INSERT INTO _marra_done VALUES (r.id);
  END LOOP;

  UPDATE public.organization_discipline_ratings odr
     SET rating_m = COALESCE(c.rating, 2000),
         peak_rating_m = COALESCE(c.peak, 2000),
         updated_at = NOW()
    FROM public.organization_discipline_ratings o
    LEFT JOIN _marra_cur c
      ON c.season_id = o.season_id
     AND c.organization_id = o.organization_id
     AND c.discipline_id = o.discipline_id
   WHERE odr.id = o.id;
END;
$$;
