-- Bank Sports League (BSL) — Initial Normalized PostgreSQL Schema
-- All timestamps stored in UTC (timestamptz); displayed in Asia/Tashkent.
-- Follows Supabase Postgres Best Practices: UUID PKs, FK indexes, strict CHECK & UNIQUE constraints.

-- Core PostgreSQL 14+ provides gen_random_uuid() natively without superuser extension grants.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Roles
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('SUPER_ADMIN', 'ORGANIZER', 'BANK_MANAGER', 'GUEST')),
  name_ru TEXT NOT NULL,
  name_uz TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Banks
CREATE TABLE IF NOT EXISTS banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  license_number TEXT,
  city TEXT NOT NULL DEFAULT 'Tashkent',
  website_url TEXT,
  logo_url TEXT,
  description_ru TEXT NOT NULL DEFAULT '',
  description_uz TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'SUSPENDED', 'REJECTED')),
  verified_at TIMESTAMPTZ,
  verified_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS banks_license_number_unique_idx
  ON banks (license_number) WHERE license_number IS NOT NULL AND license_number <> '';
CREATE INDEX IF NOT EXISTS banks_status_idx ON banks (status);

-- 3. Users / Profiles
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  job_title TEXT,
  role_id UUID NOT NULL REFERENCES roles(id),
  bank_id UUID REFERENCES banks(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS users_role_id_idx ON users (role_id);
CREATE INDEX IF NOT EXISTS users_bank_id_idx ON users (bank_id);
CREATE INDEX IF NOT EXISTS users_lower_email_idx ON users (LOWER(email));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'banks_verified_by_fkey'
  ) THEN
    ALTER TABLE banks
      ADD CONSTRAINT banks_verified_by_fkey
      FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS banks_verified_by_idx ON banks (verified_by);

-- 4. Revocable User Sessions
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_sessions_user_id_idx ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS user_sessions_expires_at_idx ON user_sessions (expires_at);

-- 5. Bank Verification Applications
CREATE TABLE IF NOT EXISTS bank_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  bank_slug TEXT NOT NULL,
  license_number TEXT,
  city TEXT NOT NULL DEFAULT 'Tashkent',
  website_url TEXT,
  description TEXT NOT NULL DEFAULT '',
  applicant_name TEXT NOT NULL,
  applicant_email TEXT NOT NULL,
  applicant_phone TEXT NOT NULL,
  applicant_title TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  review_notes TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  approved_bank_id UUID REFERENCES banks(id) ON DELETE SET NULL,
  approved_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS bank_applications_status_idx ON bank_applications (status);
CREATE INDEX IF NOT EXISTS bank_applications_reviewed_by_idx ON bank_applications (reviewed_by);
CREATE INDEX IF NOT EXISTS bank_applications_approved_bank_id_idx ON bank_applications (approved_bank_id);
CREATE INDEX IF NOT EXISTS bank_applications_approved_user_id_idx ON bank_applications (approved_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS bank_applications_pending_email_idx
  ON bank_applications (LOWER(applicant_email)) WHERE status = 'PENDING';

-- 6. Sports Catalog
CREATE TABLE IF NOT EXISTS sports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name_ru TEXT NOT NULL,
  name_uz TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  rules_summary_ru TEXT NOT NULL DEFAULT '',
  rules_summary_uz TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Teams
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id UUID NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  sport_id UUID NOT NULL REFERENCES sports(id),
  name TEXT NOT NULL,
  short_code TEXT NOT NULL CHECK (char_length(short_code) BETWEEN 2 AND 6),
  captain_name TEXT,
  coach_name TEXT,
  primary_color TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank_id, sport_id, name)
);

CREATE INDEX IF NOT EXISTS teams_bank_id_idx ON teams (bank_id);
CREATE INDEX IF NOT EXISTS teams_sport_id_idx ON teams (sport_id);
CREATE INDEX IF NOT EXISTS teams_created_by_idx ON teams (created_by);

-- 8. Players (no login accounts in MVP)
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id UUID NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  primary_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  position TEXT NOT NULL DEFAULT 'MIDFIELDER' CHECK (position IN ('GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD', 'UNIVERSAL')),
  jersey_number INTEGER CHECK (jersey_number IS NULL OR (jersey_number BETWEEN 1 AND 99)),
  birth_year INTEGER CHECK (birth_year IS NULL OR (birth_year BETWEEN 1950 AND 2012)),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS players_bank_id_idx ON players (bank_id);
CREATE INDEX IF NOT EXISTS players_primary_team_id_idx ON players (primary_team_id);

-- 9. Seasons
CREATE TABLE IF NOT EXISTS seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  year INTEGER NOT NULL CHECK (year BETWEEN 2024 AND 2100),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at > starts_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS seasons_single_active_idx ON seasons (is_active) WHERE is_active = TRUE;

-- 10. Venues
CREATE TABLE IF NOT EXISTS venues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Tashkent',
  address TEXT NOT NULL,
  surface_type TEXT NOT NULL DEFAULT 'artificial_turf',
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS venues_city_idx ON venues (city);

-- 11. Tournaments
CREATE TABLE IF NOT EXISTS tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES seasons(id),
  sport_id UUID NOT NULL REFERENCES sports(id),
  organizer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description_ru TEXT NOT NULL DEFAULT '',
  description_uz TEXT NOT NULL DEFAULT '',
  rules_ru TEXT NOT NULL DEFAULT '',
  rules_uz TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'GROUP_AND_KNOCKOUT' CHECK (format IN ('GROUP_AND_KNOCKOUT', 'LEAGUE', 'KNOCKOUT')),
  status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
  max_teams INTEGER NOT NULL DEFAULT 16 CHECK (max_teams BETWEEN 2 AND 64),
  min_roster_size INTEGER NOT NULL DEFAULT 5 CHECK (min_roster_size BETWEEN 1 AND 30),
  max_roster_size INTEGER NOT NULL DEFAULT 22 CHECK (max_roster_size BETWEEN 1 AND 40),
  registration_opens_at TIMESTAMPTZ,
  registration_closes_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  ranking_policy_json JSONB NOT NULL DEFAULT '{"champion":100,"runnerUp":70,"thirdPlace":50,"fourthPlace":30,"participant":10,"maxCountedTeamsPerBank":1,"isPilotPolicy":true}'::jsonb,
  champion_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (max_roster_size >= min_roster_size)
);

CREATE INDEX IF NOT EXISTS tournaments_season_id_idx ON tournaments (season_id);
CREATE INDEX IF NOT EXISTS tournaments_sport_id_idx ON tournaments (sport_id);
CREATE INDEX IF NOT EXISTS tournaments_organizer_id_idx ON tournaments (organizer_id);
CREATE INDEX IF NOT EXISTS tournaments_champion_team_id_idx ON tournaments (champion_team_id);
CREATE INDEX IF NOT EXISTS tournaments_status_idx ON tournaments (status);

-- 12. Team Rosters (current team membership when tournament_id IS NULL; historical tournament roster when tournament_id IS NOT NULL)
CREATE TABLE IF NOT EXISTS team_rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  tournament_id UUID REFERENCES tournaments(id) ON DELETE CASCADE,
  jersey_number INTEGER CHECK (jersey_number IS NULL OR (jersey_number BETWEEN 1 AND 99)),
  position TEXT NOT NULL DEFAULT 'MIDFIELDER' CHECK (position IN ('GOALKEEPER', 'DEFENDER', 'MIDFIELDER', 'FORWARD', 'UNIVERSAL')),
  is_captain BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LEFT', 'SUSPENDED')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS team_rosters_team_id_idx ON team_rosters (team_id);
CREATE INDEX IF NOT EXISTS team_rosters_player_id_idx ON team_rosters (player_id);
CREATE INDEX IF NOT EXISTS team_rosters_tournament_id_idx ON team_rosters (tournament_id);
CREATE UNIQUE INDEX IF NOT EXISTS team_rosters_active_squad_unique_idx
  ON team_rosters (team_id, player_id) WHERE tournament_id IS NULL AND status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS team_rosters_tournament_unique_idx
  ON team_rosters (team_id, player_id, tournament_id) WHERE tournament_id IS NOT NULL;

-- 13. Tournament Entries
CREATE TABLE IF NOT EXISTS tournament_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  bank_id UUID NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  submitted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
  review_notes TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, team_id)
);

CREATE INDEX IF NOT EXISTS tournament_entries_tournament_id_idx ON tournament_entries (tournament_id);
CREATE INDEX IF NOT EXISTS tournament_entries_team_id_idx ON tournament_entries (team_id);
CREATE INDEX IF NOT EXISTS tournament_entries_bank_id_idx ON tournament_entries (bank_id);
CREATE INDEX IF NOT EXISTS tournament_entries_submitted_by_idx ON tournament_entries (submitted_by);
CREATE INDEX IF NOT EXISTS tournament_entries_reviewed_by_idx ON tournament_entries (reviewed_by);
-- Pilot rule: at most one counted active/pending team per bank per tournament
CREATE UNIQUE INDEX IF NOT EXISTS tournament_entries_one_active_bank_idx
  ON tournament_entries (tournament_id, bank_id) WHERE status IN ('PENDING', 'APPROVED');

-- 14. Tournament Groups
CREATE TABLE IF NOT EXISTS tournament_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  advancing_count INTEGER NOT NULL DEFAULT 2 CHECK (advancing_count BETWEEN 1 AND 8),
  display_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tournament_id, code)
);

CREATE INDEX IF NOT EXISTS tournament_groups_tournament_id_idx ON tournament_groups (tournament_id);

-- 15. Group Memberships & Persisted Football Standings
CREATE TABLE IF NOT EXISTS group_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES tournament_groups(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  played INTEGER NOT NULL DEFAULT 0 CHECK (played >= 0),
  won INTEGER NOT NULL DEFAULT 0 CHECK (won >= 0),
  drawn INTEGER NOT NULL DEFAULT 0 CHECK (drawn >= 0),
  lost INTEGER NOT NULL DEFAULT 0 CHECK (lost >= 0),
  goals_for INTEGER NOT NULL DEFAULT 0 CHECK (goals_for >= 0),
  goals_against INTEGER NOT NULL DEFAULT 0 CHECK (goals_against >= 0),
  goal_difference INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  manual_tiebreak_rank INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, team_id),
  UNIQUE (tournament_id, team_id)
);

CREATE INDEX IF NOT EXISTS group_memberships_tournament_id_idx ON group_memberships (tournament_id);
CREATE INDEX IF NOT EXISTS group_memberships_group_id_idx ON group_memberships (group_id);
CREATE INDEX IF NOT EXISTS group_memberships_team_id_idx ON group_memberships (team_id);

-- 16. Matches
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  group_id UUID REFERENCES tournament_groups(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'GROUP' CHECK (stage IN ('GROUP', 'QUARTERFINAL', 'SEMIFINAL', 'THIRD_PLACE', 'FINAL')),
  round_name TEXT NOT NULL DEFAULT 'Round 1',
  match_number INTEGER NOT NULL DEFAULT 1,
  bracket_slot TEXT,
  home_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  away_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  home_placeholder TEXT,
  away_placeholder TEXT,
  venue_id UUID REFERENCES venues(id) ON DELETE SET NULL,
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'LIVE', 'FINISHED', 'POSTPONED', 'CANCELLED')),
  home_score INTEGER CHECK (home_score IS NULL OR home_score >= 0),
  away_score INTEGER CHECK (away_score IS NULL OR away_score >= 0),
  home_penalties INTEGER CHECK (home_penalties IS NULL OR home_penalties >= 0),
  away_penalties INTEGER CHECK (away_penalties IS NULL OR away_penalties >= 0),
  winner_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  next_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  next_match_slot TEXT CHECK (next_match_slot IS NULL OR next_match_slot IN ('HOME', 'AWAY')),
  loser_next_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  loser_next_match_slot TEXT CHECK (loser_next_match_slot IS NULL OR loser_next_match_slot IN ('HOME', 'AWAY')),
  result_confirmed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  result_confirmed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (home_team_id IS NULL OR away_team_id IS NULL OR home_team_id <> away_team_id)
);

CREATE INDEX IF NOT EXISTS matches_tournament_id_idx ON matches (tournament_id);
CREATE INDEX IF NOT EXISTS matches_group_id_idx ON matches (group_id);
CREATE INDEX IF NOT EXISTS matches_home_team_id_idx ON matches (home_team_id);
CREATE INDEX IF NOT EXISTS matches_away_team_id_idx ON matches (away_team_id);
CREATE INDEX IF NOT EXISTS matches_venue_id_idx ON matches (venue_id);
CREATE INDEX IF NOT EXISTS matches_winner_team_id_idx ON matches (winner_team_id);
CREATE INDEX IF NOT EXISTS matches_next_match_id_idx ON matches (next_match_id);
CREATE INDEX IF NOT EXISTS matches_loser_next_match_id_idx ON matches (loser_next_match_id);
CREATE INDEX IF NOT EXISTS matches_result_confirmed_by_idx ON matches (result_confirmed_by);
CREATE INDEX IF NOT EXISTS matches_status_scheduled_idx ON matches (status, scheduled_at);

-- 17. Match Events
CREATE TABLE IF NOT EXISTS match_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('GOAL', 'OWN_GOAL', 'PENALTY_GOAL', 'YELLOW_CARD', 'RED_CARD', 'ASSIST', 'PENALTY_SHOOTOUT_SCORED', 'PENALTY_SHOOTOUT_MISSED')),
  minute INTEGER NOT NULL CHECK (minute BETWEEN 0 AND 150),
  extra_minute INTEGER CHECK (extra_minute IS NULL OR (extra_minute BETWEEN 1 AND 30)),
  note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS match_events_match_id_idx ON match_events (match_id);
CREATE INDEX IF NOT EXISTS match_events_team_id_idx ON match_events (team_id);
CREATE INDEX IF NOT EXISTS match_events_player_id_idx ON match_events (player_id);
CREATE INDEX IF NOT EXISTS match_events_created_by_idx ON match_events (created_by);

-- 18. Ranking Awards (Bank Ranking Engine output)
CREATE TABLE IF NOT EXISTS ranking_awards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES seasons(id),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  sport_id UUID NOT NULL REFERENCES sports(id),
  bank_id UUID NOT NULL REFERENCES banks(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  placement INTEGER NOT NULL CHECK (placement >= 1),
  points_awarded INTEGER NOT NULL CHECK (points_awarded >= 0),
  policy_snapshot_json JSONB NOT NULL,
  awarded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Prevents duplicate awards and enforces one counted team per bank per tournament
  UNIQUE (tournament_id, bank_id)
);

CREATE INDEX IF NOT EXISTS ranking_awards_season_id_idx ON ranking_awards (season_id);
CREATE INDEX IF NOT EXISTS ranking_awards_tournament_id_idx ON ranking_awards (tournament_id);
CREATE INDEX IF NOT EXISTS ranking_awards_sport_id_idx ON ranking_awards (sport_id);
CREATE INDEX IF NOT EXISTS ranking_awards_bank_id_idx ON ranking_awards (bank_id);
CREATE INDEX IF NOT EXISTS ranking_awards_team_id_idx ON ranking_awards (team_id);
CREATE INDEX IF NOT EXISTS ranking_awards_awarded_by_idx ON ranking_awards (awarded_by);

-- 19. Invitations
CREATE TABLE IF NOT EXISTS invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_id UUID NOT NULL REFERENCES roles(id),
  bank_id UUID REFERENCES banks(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS invitations_role_id_idx ON invitations (role_id);
CREATE INDEX IF NOT EXISTS invitations_bank_id_idx ON invitations (bank_id);
CREATE INDEX IF NOT EXISTS invitations_invited_by_idx ON invitations (invited_by);
CREATE INDEX IF NOT EXISTS invitations_lower_email_idx ON invitations (LOWER(email));

-- 20. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS audit_logs_actor_user_id_idx ON audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs (created_at DESC);

-- Reference Catalog Seed (static definitions only — zero fictional banks or tournaments)
INSERT INTO roles (code, name_ru, name_uz, description)
VALUES
  ('SUPER_ADMIN', 'Суперадминистратор', 'Superadministrator', 'Full platform governance, bank verification, roles, and official rankings'),
  ('ORGANIZER', 'Организатор турниров', 'Turnir tashkilotchisi', 'Assigned tournament configuration, approvals, schedules, and result confirmation'),
  ('BANK_MANAGER', 'Представитель банка', 'Bank vakili', 'Verified bank profile, teams, player rosters, and tournament applications'),
  ('GUEST', 'Гость', 'Mehmon', 'Public read-only access to league standings, schedules, and rankings')
ON CONFLICT (code) DO NOTHING;

INSERT INTO sports (slug, name_ru, name_uz, is_active, rules_summary_ru, rules_summary_uz)
VALUES
  ('football', 'Футбол', 'Futbol', TRUE, 'Победа — 3 очка, ничья — 1 очко, поражение — 0 очков. Групповой этап и плей-офф.', 'G''alaba — 3 ochko, durang — 1 ochko, mag''lubiyat — 0 ochko. Guruh bosqichi va pley-off.'),
  ('futsal', 'Футзал', 'Futzal', FALSE, 'Планируется в следующих сезонах лиги.', 'Keyingi mavsumlarda rejalashtirilgan.'),
  ('volleyball', 'Волейбол', 'Voleybol', FALSE, 'Планируется в следующих сезонах лиги.', 'Keyingi mavsumlarda rejalashtirilgan.'),
  ('basketball', 'Баскетбол', 'Basketbol', FALSE, 'Планируется в следующих сезонах лиги.', 'Keyingi mavsumlarda rejalashtirilgan.'),
  ('table-tennis', 'Настольный теннис', 'Stol tennisi', FALSE, 'Планируется в следующих сезонах лиги.', 'Keyingi mavsumlarda rejalashtirilgan.'),
  ('chess', 'Шахматы', 'Shaxmat', FALSE, 'Планируется в следующих сезонах лиги.', 'Keyingi mavsumlarda rejalashtirilgan.')
ON CONFLICT (slug) DO NOTHING;
