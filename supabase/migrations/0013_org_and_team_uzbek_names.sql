-- MARRA: optional Uzbek names for organizations and teams.
--   organizations.name / short_name stay the canonical (Russian or English) name;
--   name_uz / short_name_uz hold the Uzbek variant, shown on Uzbek pages when set.
--   teams.name_uz does the same for team names. English names need no Uzbek
--   variant and keep NULL.
--   Data: Uzbek name of the National University of Uzbekistan ("Milliy Universitet",
--   short "Milliy") and the full official name of TEAM University.
-- Dual-stack PostgreSQL + PGlite compatible, idempotent.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS name_uz TEXT,
  ADD COLUMN IF NOT EXISTS short_name_uz TEXT;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS name_uz TEXT;

UPDATE public.organizations
SET name_uz = 'Milliy Universitet',
    short_name_uz = 'Milliy',
    updated_at = NOW()
WHERE slug = 'natsionalnyy-universitet-uzbekistana'
  AND name_uz IS NULL;

UPDATE public.teams t
SET name_uz = 'Milliy Universitet'
FROM public.organizations o
WHERE o.id = t.organization_id
  AND o.slug = 'natsionalnyy-universitet-uzbekistana'
  AND t.name = 'Национальный университет Узбекистана'
  AND t.name_uz IS NULL;

UPDATE public.organizations
SET name = 'Tashkent Entrepreneurship and Applied Management University',
    updated_at = NOW()
WHERE slug = 'team-university'
  AND name = 'TEAM University';

UPDATE public.teams t
SET name = 'Tashkent Entrepreneurship and Applied Management University'
FROM public.organizations o
WHERE o.id = t.organization_id
  AND o.slug = 'team-university'
  AND t.name = 'TEAM University';
