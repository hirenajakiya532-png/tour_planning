#!/usr/bin/env bash
set -euo pipefail
# Restore PostgreSQL backup into target DATABASE_URL
BACKUP_FILE="${1:?Usage: restore.sh <backup.sql.gz>}"
: "${DATABASE_URL:?DATABASE_URL must be set}"

if [ -f "${BACKUP_FILE}.sha256" ]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL" --single-transaction -v ON_ERROR_STOP=1
echo "Restore complete from: $BACKUP_FILE"
