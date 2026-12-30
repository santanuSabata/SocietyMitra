#!/usr/bin/env bash
set -euo pipefail

DATABASE_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/societymitra}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_FILE="$(dirname "$0")/societymitra-${STAMP}.dump"

echo "Creating PostgreSQL backup at ${OUT_FILE}..."
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "$OUT_FILE"
echo "Backup completed successfully."
