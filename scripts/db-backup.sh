#!/usr/bin/env bash
# Encrypted logical backup of the LOM database.
#
# Usage: scripts/db-backup.sh <output-dir>
# Environment:
#   SUPABASE_DB_URL        Postgres connection string (Supabase *session pooler*, port 5432;
#                          GitHub runners have no IPv6, so not the direct db.<ref> host).
#   BACKUP_AGE_RECIPIENT   age public key ("age1..."). Only the matching private key,
#                          kept offline by the owner, can decrypt the backup.
#   BACKUP_SCHEMAS         optional, space-separated; default "public private auth".
#
# Writes <output-dir>/lom-<UTC timestamp>.dump.age and a .sha256 next to it. The
# plaintext dump never leaves the temp directory and is deleted on exit.
set -euo pipefail

out_dir="${1:?usage: db-backup.sh <output-dir>}"
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is not set (add it as a repository secret)}"
: "${BACKUP_AGE_RECIPIENT:?BACKUP_AGE_RECIPIENT is not set (age public key, repository variable)}"
case "$BACKUP_AGE_RECIPIENT" in
  age1*) ;;
  *) echo "BACKUP_AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 2 ;;
esac
schemas="${BACKUP_SCHEMAS:-public private auth}"
for schema in $schemas; do
  case "$schema" in
    public|private|auth) ;;
    *) echo "Unsupported schema in BACKUP_SCHEMAS: $schema" >&2; exit 2 ;;
  esac
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$work/lom-$stamp.dump"

schema_args=()
for schema in $schemas; do schema_args+=(--schema="$schema"); done

# Custom format: compressed, restorable per table with pg_restore.
# No owner/privilege statements so it restores into any project or scratch database.
pg_dump --dbname="$SUPABASE_DB_URL" --format=custom --compress=6 \
  --no-owner --no-privileges "${schema_args[@]}" --file="$dump"

# Refuse to publish an unreadable or empty dump.
entries="$(pg_restore --list "$dump" | grep -c ' TABLE DATA ' || true)"
if [ "${entries:-0}" -lt 1 ]; then
  echo "Backup verification failed: no table data in dump" >&2
  exit 1
fi
echo "Dump verified: $entries tables with data ($(du -h "$dump" | cut -f1))."

mkdir -p "$out_dir"
encrypted="$out_dir/lom-$stamp.dump.age"
age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$encrypted" "$dump"
(cd "$out_dir" && sha256sum "$(basename "$encrypted")" > "$(basename "$encrypted").sha256")
echo "Encrypted backup: $encrypted"
