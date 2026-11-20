-- Bank Sports League (BSL) — Least-Privilege PostgreSQL Role Provisioning
--
-- Usage (run ONCE as PostgreSQL bootstrap superuser on your Uzbekistan PostgreSQL 16+ instance):
--   psql "$POSTGRES_ADMIN_URL" \
--     -v bsl_migrator_password="'REPLACE_STRONG_MIGRATOR_PASSWORD'" \
--     -v bsl_app_password="'REPLACE_STRONG_APP_PASSWORD'" \
--     -v bsl_backup_password="'REPLACE_STRONG_BACKUP_PASSWORD'" \
--     -f deploy/postgres/init-roles.sql
--
-- NEVER commit real passwords to Git. Pass passwords via secret manager or interactive prompt.

-- 1. Schema Migrator Role (used ONLY during CI/CD or manual `npm run db:migrate` via MIGRATION_DATABASE_URL)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_migrator') THEN
    CREATE ROLE bsl_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOBYPASSRLS;
  END IF;
END $$;
ALTER ROLE bsl_migrator WITH PASSWORD :bsl_migrator_password;

-- 2. Runtime NOLOGIN Group Role (permissions and append-only audit_logs granted in migration 0003)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app_runtime') THEN
    CREATE ROLE bsl_app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

-- 3. Application Runtime Login Role (used by Next.js server via DATABASE_URL)
-- Strictly NOSUPERUSER and NOBYPASSRLS so PostgreSQL Row-Level Security CANNOT be bypassed.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_app') THEN
    CREATE ROLE bsl_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE INHERIT NOBYPASSRLS;
  END IF;
END $$;
ALTER ROLE bsl_app WITH PASSWORD :bsl_app_password;
GRANT bsl_app_runtime TO bsl_app;

-- 4. Dedicated Read-Only Backup Role (BYPASSRLS strictly for consistent logical pg_dump; NO write privileges)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bsl_backup_reader') THEN
    CREATE ROLE bsl_backup_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT BYPASSRLS;
  END IF;
END $$;
ALTER ROLE bsl_backup_reader WITH PASSWORD :bsl_backup_password;

-- Database & schema ownership for least-privilege separation
GRANT CONNECT ON DATABASE bsl_production TO bsl_migrator, bsl_app, bsl_backup_reader;
GRANT USAGE, CREATE ON SCHEMA public TO bsl_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO bsl_app_runtime, bsl_app, bsl_backup_reader;

-- Ensure future tables created by bsl_migrator are readable by bsl_backup_reader
ALTER DEFAULT PRIVILEGES FOR ROLE bsl_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO bsl_backup_reader;

-- Verification query: confirm bsl_app has NOSUPERUSER and NOBYPASSRLS
SELECT rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
FROM pg_roles
WHERE rolname IN ('bsl_migrator', 'bsl_app_runtime', 'bsl_app', 'bsl_backup_reader')
ORDER BY rolname;
