#!/usr/bin/env bash
# Restores a backup into an EMPTY database. Usage: TARGET_DATABASE_URL=... npm run restore -- backups/20270101T000000Z
set -euo pipefail
: "${TARGET_DATABASE_URL:?Set TARGET_DATABASE_URL to the new, empty database}"
from="${1:?Give the backup folder}"
[ -f "$from/database.dump" ] || { echo "No database.dump in $from" >&2; exit 1; }
tables=$(psql "$TARGET_DATABASE_URL" -tAc "select count(*) from information_schema.tables where table_schema = 'public'")
[ "$tables" = 0 ] || { echo "The target database is not empty. Create a new one and restore there, so that nothing is overwritten." >&2; exit 1; }
pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$TARGET_DATABASE_URL" "$from/database.dump"
echo "Database restored: $(psql "$TARGET_DATABASE_URL" -tAc 'select count(*) from users') accounts, $(psql "$TARGET_DATABASE_URL" -tAc 'select count(*) from bookings') bookings."
if [ -f "$from/files.tar.gz" ]; then
  files="${TARGET_STORAGE_DIR:-}"
  if [ -n "$files" ]; then mkdir -p "$files"; tar -xzf "$from/files.tar.gz" -C "$files"; echo "Files restored to $files"; else echo "Uploaded files were not restored: set TARGET_STORAGE_DIR to restore $from/files.tar.gz"; fi
fi
