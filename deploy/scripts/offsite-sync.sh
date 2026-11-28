#!/usr/bin/env bash
# Bank Sports League (BSL) — Encrypted-Only Off-Server Backup Sync Script
#
# Copies ONLY GPG-encrypted backup archives (*.gpg and *.gpg.sha256) to a remote
# off-server destination via `rclone`. Explicitly refuses to sync unencrypted
# database dumps or upload archives off the VPS.
#
# Required env:
#   OFFSITE_RCLONE_REMOTE   Configured rclone destination (e.g. bsl-offsite:bsl-backups-prod)
# Optional env:
#   BACKUP_DIR              Local backup directory (default: /var/backups/bsl)

set -euo pipefail

: "${OFFSITE_RCLONE_REMOTE:?OFFSITE_RCLONE_REMOTE must be set}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/bsl/postgres}"

if ! command -v rclone >/dev/null 2>&1; then
  echo "[BSL offsite-sync] ERROR: rclone is not installed." >&2
  exit 1
fi

if [[ ! -d "${BACKUP_DIR}" ]]; then
  echo "[BSL offsite-sync] ERROR: Backup directory not found: ${BACKUP_DIR}" >&2
  exit 1
fi

ENCRYPTED_COUNT="$(find "${BACKUP_DIR}" -maxdepth 1 -type f -name '*.gpg' | wc -l | tr -d ' ')"
if [[ "${ENCRYPTED_COUNT}" -eq 0 ]]; then
  echo "[BSL offsite-sync] ERROR: No *.gpg encrypted archives found in ${BACKUP_DIR}. Refusing to upload unencrypted data." >&2
  exit 1
fi

echo "[BSL offsite-sync] Syncing ${ENCRYPTED_COUNT} GPG-encrypted archive(s) to ${OFFSITE_RCLONE_REMOTE}..."
rclone copy "${BACKUP_DIR}" "${OFFSITE_RCLONE_REMOTE}" \
  --include "*.gpg" \
  --include "*.gpg.sha256" \
  --exclude "*" \
  --checksum \
  --transfers 2 \
  --retries 3

echo "[BSL offsite-sync] Off-server encrypted sync completed successfully."
