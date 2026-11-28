#!/usr/bin/env bash
# Bank Sports League (BSL) — Automated Logical PostgreSQL & Uploads Backup Script
#
# Required env:
#   BACKUP_DATABASE_URL  PostgreSQL connection URL (preferably bsl_backup_reader)
# Optional env:
#   BACKUP_DIR           Target backup directory (default: /var/backups/bsl/postgres)
#   BACKUP_UPLOADS_DIR   Optional local bank logo directory to archive (e.g. /var/lib/bsl/uploads/banks)
#   RETENTION_DAYS       Number of days to retain backups (default: 30)
#   GPG_RECIPIENT        If set, encrypts backups with GPG for off-host Uzbekistan storage

set -euo pipefail
umask 077

: "${BACKUP_DATABASE_URL:?BACKUP_DATABASE_URL must be set}"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/bsl/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/bsl-${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

echo "[BSL backup] Starting custom-format pg_dump at ${TIMESTAMP}..."
# Pass connection URI via environment variable rather than CLI argv so credentials never appear in ps / /proc/<pid>/cmdline
PGDATABASE="${BACKUP_DATABASE_URL}" pg_dump \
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
  echo "[BSL backup] Encrypted DB backup written: ${OUT_FILE}.gpg"
else
  echo "[BSL backup] DB backup written: ${OUT_FILE}"
fi

# Optional archival of local persistent uploads (e.g. verified bank logos when BSL_STORAGE_DRIVER=local)
if [[ -n "${BACKUP_UPLOADS_DIR:-}" && -d "${BACKUP_UPLOADS_DIR}" ]]; then
  UPLOADS_ARCHIVE="${BACKUP_DIR}/bsl-uploads-${TIMESTAMP}.tar.gz"
  echo "[BSL backup] Archiving uploaded bank logos from ${BACKUP_UPLOADS_DIR}..."
  tar -czf "${UPLOADS_ARCHIVE}" -C "${BACKUP_UPLOADS_DIR}" .
  sha256sum "${UPLOADS_ARCHIVE}" > "${UPLOADS_ARCHIVE}.sha256"
  if [[ -n "${GPG_RECIPIENT:-}" ]]; then
    gpg --batch --yes --encrypt --recipient "${GPG_RECIPIENT}" --output "${UPLOADS_ARCHIVE}.gpg" "${UPLOADS_ARCHIVE}"
    sha256sum "${UPLOADS_ARCHIVE}.gpg" > "${UPLOADS_ARCHIVE}.gpg.sha256"
    shred -u "${UPLOADS_ARCHIVE}" "${UPLOADS_ARCHIVE}.sha256" || rm -f "${UPLOADS_ARCHIVE}" "${UPLOADS_ARCHIVE}.sha256"
    echo "[BSL backup] Encrypted uploads backup written: ${UPLOADS_ARCHIVE}.gpg"
  else
    echo "[BSL backup] Uploads backup written: ${UPLOADS_ARCHIVE}"
  fi
fi

echo "[BSL backup] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f \( \
  -name "bsl-*.dump" -o -name "bsl-*.dump.sha256" \
  -o -name "bsl-*.dump.gpg" -o -name "bsl-*.dump.gpg.sha256" \
  -o -name "bsl-uploads-*.tar.gz" -o -name "bsl-uploads-*.tar.gz.sha256" \
  -o -name "bsl-uploads-*.tar.gz.gpg" -o -name "bsl-uploads-*.tar.gz.gpg.sha256" \
\) -mtime "+${RETENTION_DAYS}" -delete

echo "[BSL backup] Completed successfully."
