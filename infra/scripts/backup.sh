#!/usr/bin/env bash
set -euo pipefail
# Automated encrypted-ready PostgreSQL backup script
BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

: "${DATABASE_URL:?DATABASE_URL must be set}"

FILE="$BACKUP_DIR/tourify_${TIMESTAMP}.sql.gz"
pg_dump "$DATABASE_URL" --no-owner --no-acl | gzip > "$FILE"
sha256sum "$FILE" > "${FILE}.sha256"

# Retain last 14 days
find "$BACKUP_DIR" -name "tourify_*.sql.gz*" -mtime +14 -delete
echo "Backup written: $FILE"
