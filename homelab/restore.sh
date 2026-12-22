#!/usr/bin/env bash
# Put a backup back into the running app (disaster, or moving to a new machine).
#   restore.sh <backup.dump>     the .uploads.tgz next to it comes along
# Nothing is deleted: the current database is backed up, then kept under
# another name (organizy_before_<time>), and photos are only added.
. "$(dirname "$0")/common.sh"

dump=${1:?which backup? see ls ~/organizy/backups}
[ -f "$dump" ] || { echo "no such file: $dump"; exit 1; }
if [ -t 0 ]; then
  read -rp "Replace what the app shows with $(basename "$dump")? Type yes: " ok
  [ "$ok" = yes ] || exit 1
fi

exec 9>"$HOME_DIR/.deploy.lock"
flock -w 900 9
commit=$(cat "$DEPLOYED")
ORGANIZY_LOCKED=1 "$(dirname "$0")/backup.sh" pre-restore

in_db() { compose "$commit" exec -T db sh -c "$1"; }
stamp=$(date +%Y%m%d_%H%M%S)
# First beside the live one: a bad file stops here and changes nothing.
in_db "createdb -U \"\$POSTGRES_USER\" restored_$stamp"
in_db "pg_restore -U \"\$POSTGRES_USER\" -d restored_$stamp --no-owner --no-privileges --exit-on-error" <"$dump"

compose "$commit" stop frontend backend
in_db "psql -U \"\$POSTGRES_USER\" -d postgres -v ON_ERROR_STOP=1 -q \
  -c \"ALTER DATABASE \$POSTGRES_DB RENAME TO organizy_before_$stamp\" \
  -c \"ALTER DATABASE restored_$stamp RENAME TO \$POSTGRES_DB\""
uploads=${dump%.dump}.uploads.tgz
if [ -f "$uploads" ]; then
  compose "$commit" run --rm --no-deps -T backend tar -C /data --no-overwrite-dir -xzf - <"$uploads"
fi
# `migrate` runs first and brings an older backup up to this version.
compose "$commit" up -d --wait --wait-timeout 180
healthy || { alert "restored $(basename "$dump"), but the app isn't healthy"; exit 1; }
log "restored $(basename "$dump"); the database from before is organizy_before_$stamp"
