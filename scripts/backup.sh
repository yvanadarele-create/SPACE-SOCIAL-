#!/usr/bin/env bash
# Saves the database, and the uploaded files when they are on this machine. Usage: npm run backup [-- folder]
set -euo pipefail
[ -f .env ] && [ -z "${DATABASE_URL:-}" ] && DATABASE_URL=$(grep -m1 '^DATABASE_URL=' .env | cut -d= -f2-)
: "${DATABASE_URL:?Set DATABASE_URL}"
umask 077   # backups hold personal data: only this user may read them
out="${1:-backups}/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$out"
pg_dump --format=custom --no-owner --no-privileges --file="$out/database.dump" "$DATABASE_URL"
pg_restore --list "$out/database.dump" > /dev/null   # fails when the file cannot be read back
files="${STORAGE_LOCAL_DIR:-./.storage}"
if [ "${STORAGE_PROVIDER:-local}" = local ] && [ -d "$files" ]; then tar -czf "$out/files.tar.gz" -C "$files" .; fi
echo "Backup written to $out"
