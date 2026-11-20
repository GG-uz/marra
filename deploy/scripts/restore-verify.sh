#!/usr/bin/env bash
# Bank Sports League (BSL) — Non-Destructive Backup Restore Verification Script
#
# Verifies checksum integrity and performs a full test restore into a temporary database,
# checking critical tables and schema migrations without touching production data.
#
# Usage:
#   ADMIN_DATABASE_URL="postgres://postgres:***@127.0.0.1:5432/postgres" \
#     ./deploy/scripts/restore-verify.sh /var/backups/bsl/postgres/bsl-20261120T000000Z.dump

set -euo pipefail

DUMP_FILE="${1:?Usage: $0 <path-to-bsl-backup.dump>}"
: "${ADMIN_DATABASE_URL:?ADMIN_DATABASE_URL must point to maintenance database (e.g. /postgres)}"

if [[ ! -f "${DUMP_FILE}" ]]; then
  echo "[BSL restore-verify] Backup file not found: ${DUMP_FILE}" >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "[BSL restore-verify] Verifying SHA-256 checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

VERIFY_DB="bsl_restore_verify_$(date -u +%s)"
BASE_URL="${ADMIN_DATABASE_URL%/*}"
VERIFY_URL="${BASE_URL}/${VERIFY_DB}"

cleanup() {
  echo "[BSL restore-verify] Dropping temporary verification database ${VERIFY_DB}..."
  psql "${ADMIN_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ${VERIFY_DB};" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[BSL restore-verify] Creating temporary database ${VERIFY_DB}..."
psql "${ADMIN_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${VERIFY_DB};"

echo "[BSL restore-verify] Restoring backup into ${VERIFY_DB}..."
pg_restore \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  --dbname="${VERIFY_URL}" \
  "${DUMP_FILE}"

echo "[BSL restore-verify] Running integrity assertions..."
psql "${VERIFY_URL}" -v ON_ERROR_STOP=1 <<'SQL'
SELECT
  (SELECT COUNT(*) FROM schema_migrations) AS migrations_applied,
  (SELECT COUNT(*) FROM roles) AS roles_count,
  (SELECT COUNT(*) FROM banks) AS banks_count,
  (SELECT COUNT(*) FROM tournaments) AS tournaments_count,
  (SELECT COUNT(*) FROM audit_logs) AS audit_logs_count;
SQL

echo "[BSL restore-verify] Restore verification PASSED."
