#!/usr/bin/env bash
# Bank Sports League (BSL) — Deterministic Application Container Rollback Script
#
# Rolls back the `web` service to a previously built & tagged Docker image
# (`bsl-web:<TARGET_TAG>`) and verifies live /api/health recovery.
#
# IMPORTANT: SQL migrations in `supabase/migrations/` are forward-only.
# If a failed release introduced an incompatible schema change, restore the
# pre-release PostgreSQL backup BEFORE bringing up the previous web image.
#
# Usage:
#   ./deploy/scripts/rollback.sh mvp-v1.0.0

set -euo pipefail

TARGET_TAG="${1:?Usage: $0 <previous-image-tag> (e.g. mvp-v1.0.0)}"
COMPOSE_FILE="${COMPOSE_FILE:-deploy/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-deploy/.env.prod}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "[BSL rollback] ERROR: Env file not found: ${ENV_FILE}" >&2
  exit 1
fi

if ! docker image inspect "bsl-web:${TARGET_TAG}" >/dev/null 2>&1; then
  echo "[BSL rollback] ERROR: Docker image bsl-web:${TARGET_TAG} not found locally." >&2
  docker images bsl-web --format "table {{.Repository}}:{{.Tag}}\t{{.CreatedAt}}\t{{.Size}}"
  exit 1
fi

echo "[BSL rollback] Switching web container to bsl-web:${TARGET_TAG}..."
BSL_IMAGE_TAG="${TARGET_TAG}" \
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" \
  up -d --no-build --force-recreate web

echo "[BSL rollback] Waiting for web container healthcheck..."
for attempt in $(seq 1 20); do
  STATUS="$(docker inspect --format='{{.State.Health.Status}}' bsl-web 2>/dev/null || echo 'starting')"
  if [[ "${STATUS}" == "healthy" ]]; then
    echo "[BSL rollback] SUCCESS: bsl-web:${TARGET_TAG} is healthy."
    exit 0
  fi
  echo "[BSL rollback] Attempt ${attempt}/20: status=${STATUS}"
  sleep 2
done

echo "[BSL rollback] ERROR: bsl-web:${TARGET_TAG} did not become healthy within 40s." >&2
docker logs --tail 50 bsl-web >&2 || true
exit 1
