#!/usr/bin/env bash
# =============================================================================
# RentFlow Agent — VPS deploy script
# =============================================================================
# Run on the VPS after pushing to main. Idempotent — safe to re-run.
#
#   1. Pull latest code
#   2. Build the API image
#   3. Recreate the container
#   4. Tail the first ~30s of logs so you can confirm it boots
#
# Usage:  ./bin/deploy.sh
# =============================================================================
set -euo pipefail

cd "$(dirname "$0")/.."

echo "▶ Pulling latest from origin/main..."
git fetch origin
git reset --hard origin/main

echo "▶ Building API image (this can take 1-3 min on first run)..."
docker compose -f docker-compose.prod.yml build api

echo "▶ Recreating container..."
docker compose -f docker-compose.prod.yml up -d --force-recreate api

echo "▶ Waiting for the container healthcheck (up to 90s)..."
# Port 3001 is only exposed inside the docker network, so ask Docker, not localhost.
status=starting
for _ in $(seq 1 30); do
  status=$(docker inspect -f '{{.State.Health.Status}}' rentflow-api 2>/dev/null || echo missing)
  [ "$status" = starting ] || [ "$status" = missing ] || break
  sleep 3
done
if [ "$status" = healthy ]; then
  echo "✅ API is healthy."
else
  echo "⚠ Health check failed ($status) — tailing logs:"
  docker compose -f docker-compose.prod.yml logs --tail=80 api
  exit 1
fi

echo "▶ Recent logs:"
docker compose -f docker-compose.prod.yml logs --tail=30 api
