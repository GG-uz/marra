-- MARRA: knockout tournaments drawn by lot, and the referee's name on a match.
--   1. New knockout stages for a drawn bracket:
--        PLAY_IN      — a play-in ("стыковой") match that evens the field to 8/16/32/64,
--        ROUND_OF_64, ROUND_OF_32, ROUND_OF_16 — the rounds before the quarterfinals.
--      They are official knockout matches: rated like the other knockout stages
--      (only QUALIFICATION stays unrated).
--   2. matches.referee_name: who refereed the match (first and last name only,
--      free text, shown on the public match page). NULL = not stated.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_stage_check;

ALTER TABLE public.matches
  ADD CONSTRAINT matches_stage_check
  CHECK (stage IN (
    'QUALIFICATION', 'GROUP', 'PLAY_IN', 'ROUND_OF_64', 'ROUND_OF_32',
    'ROUND_OF_16', 'QUARTERFINAL', 'SEMIFINAL', 'THIRD_PLACE', 'FINAL'
  ));

ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS referee_name TEXT;

ALTER TABLE public.matches DROP CONSTRAINT IF EXISTS matches_referee_name_length_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_referee_name_length_check
  CHECK (referee_name IS NULL OR char_length(referee_name) BETWEEN 2 AND 120);
