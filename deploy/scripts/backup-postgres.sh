#!/usr/bin/env bash
# Bank Sports League (BSL) — Automated Logical PostgreSQL Backup Script
#
# Required env:
#   BACKUP_DATABASE_URL  PostgreSQL connection URL (preferably bsl_backup_reader)
# Optional env:
#   BACKUP_DIR           Target backup directory (default: /var/backups/bsl/postgres)
#   RETENTION_DAYS       Number of days to retain backups (default: 30)
#   GPG_RECIPIENT        If set, encrypts the dump with GPG for off-host Uzbekistan storage

set -euo pipefail
umask 077

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL must be set}"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/bsl/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/bsl-${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

echo "[BSL backup] Starting custom-format pg_dump at ${TIMESTAMP}..."
pg_dump "${BACKUP_DATABASE_URL}" \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file="${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"

if [[ -n "${GPG_RECIPIENT:-}" ]]; then
  echo "[BSL backup] Encrypting dump for GPG recipient ${GPG_RECIPIENT}..."
  gpg --batch --yes --encrypt --recipient "${GPG_RECIPIENT}" --output "${OUT_FILE}.gpg" "${OUT_FILE}"
  sha256sum "${OUT_FILE}.gpg" > "${OUT_FILE}.gpg.sha256"
  shred -u "${OUT_FILE}" "${OUT_FILE}.sha256" || rm -f "${OUT_FILE}" "${OUT_FILE}.sha256"
  echo "[BSL backup] Encrypted backup written: ${OUT_FILE}.gpg"
else
  echo "[BSL backup] Backup written: ${OUT_FILE}"
fi

echo "[BSL backup] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f \( -name "bsl-*.dump" -o -name "bsl-*.dump.sha256" -o -name "bsl-*.dump.gpg" -o -name "bsl-*.dump.gpg.sha256" \) -mtime "+${RETENTION_DAYS}" -delete

echo "[BSL backup] Completed successfully."
