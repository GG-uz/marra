#!/usr/bin/env bash
# MARRA — Non-Destructive Backup Restore Verification Script
#
# Verifies checksum integrity and performs a full test restore into a temporary database,
# checking critical tables and schema migrations without touching production data.
# Passes connection URIs via environment variables so credentials are never exposed in process argv.
#
# Usage:
#   ADMIN_DATABASE_URL="postgres://postgres:***@127.0.0.1:5432/postgres?sslmode=require" \
#     ./deploy/scripts/restore-verify.sh /var/backups/bsl/postgres/bsl-20261120T000000Z.dump

set -euo pipefail
umask 077

DUMP_FILE="${1:?Usage: $0 <path-to-bsl-backup.dump>}"
: "${ADMIN_DATABASE_URL:?ADMIN_DATABASE_URL must point to maintenance database (e.g. /postgres)}"

if [[ ! -f "${DUMP_FILE}" ]]; then
  echo "[MARRA restore-verify] Backup file not found: ${DUMP_FILE}" >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "[MARRA restore-verify] Verifying SHA-256 checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

VERIFY_DB="bsl_restore_verify_$(date -u +%s)_$$"
if [[ ! "${VERIFY_DB}" =~ ^[a-z0-9_]+$ ]]; then
  echo "[MARRA restore-verify] Invalid generated database identifier" >&2
  exit 1
fi

# Preserve optional query parameters (e.g. ?sslmode=require) when swapping database name
URL_NO_QUERY="${ADMIN_DATABASE_URL%%\?*}"
URL_QUERY=""
if [[ "${ADMIN_DATABASE_URL}" == *\?* ]]; then
  URL_QUERY="?${ADMIN_DATABASE_URL#*\?}"
fi
BASE_URL="${URL_NO_QUERY%/*}"
VERIFY_URL="${BASE_URL}/${VERIFY_DB}${URL_QUERY}"

cleanup() {
  echo "[MARRA restore-verify] Dropping temporary verification database ${VERIFY_DB}..."
  PGDATABASE="${ADMIN_DATABASE_URL}" psql -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${VERIFY_DB}\";" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[MARRA restore-verify] Creating temporary database ${VERIFY_DB}..."
PGDATABASE="${ADMIN_DATABASE_URL}" psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${VERIFY_DB}\";"

echo "[MARRA restore-verify] Restoring backup into ${VERIFY_DB}..."
PGDATABASE="${VERIFY_URL}" pg_restore \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  --dbname="${VERIFY_DB}" \
  "${DUMP_FILE}"

echo "[MARRA restore-verify] Running integrity assertions..."
PGDATABASE="${VERIFY_URL}" psql -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT COUNT(*) FROM schema_migrations) AS migrations_applied,
  (SELECT COUNT(*) FROM roles) AS roles_count,
  (SELECT COUNT(*) FROM organizations) AS organizations_count,
  (SELECT COUNT(*) FROM tournaments) AS tournaments_count,
  (SELECT COUNT(*) FROM audit_logs) AS audit_logs_count;
SQL

echo "[MARRA restore-verify] Restore verification PASSED."
