#!/usr/bin/env bash
# Back up the database and the uploaded photos into ~/organizy/backups.
#   backup.sh [label]     label: "nightly" (default) or e.g. "pre-deploy"
# Keeps the newest 14 of each label. Checked before it counts as a backup.
. "$(dirname "$0")/common.sh"

KEEP=14
label=${1:-nightly}
name=organizy-$label-$(date +%Y-%m-%d-%H%M%S)
tmp=
# On any exit that isn't a success, also from inside a function.
finish() {
  local code=$?
  [ -z "$tmp" ] || rm -r "$tmp"
  [ "$code" -eq 0 ] || alert "backup failed ($label)"
}
trap finish EXIT

# Not while a deploy is replacing the containers (deploy.sh holds this lock
# itself when it asks for its own backup).
if [ -z "${ORGANIZY_LOCKED:-}" ]; then
  exec 9>"$HOME_DIR/.deploy.lock"
  flock -w 900 9
fi

commit=$(cat "$DEPLOYED")
mkdir -p "$BACKUPS"
chmod 700 "$BACKUPS"
umask 077
tmp=$(mktemp -d "$BACKUPS/.tmp.XXXXXX")

in_db() { compose "$commit" exec -T db sh -c "$1"; }

in_db 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' >"$tmp/$name.dump"
# A container of its own: works even while the backend itself won't start.
compose "$commit" run --rm --no-deps -T backend tar -C /data -czf - uploads >"$tmp/$name.uploads.tgz"
# Rows per table, to compare with after a restore (homelab/restore-check.sh).
in_db 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atq' <"$(dirname "$0")/count-rows.sql" >"$tmp/$name.counts"

# Readable? A cut-off file must not push a good backup out of the 14.
in_db 'pg_restore --list >/dev/null' <"$tmp/$name.dump"
tar -tzf "$tmp/$name.uploads.tgz" >/dev/null
grep -q '|' "$tmp/$name.counts"
mv "$tmp/$name".* "$BACKUPS/"

for ext in dump uploads.tgz counts; do
  ls -1t "$BACKUPS"/organizy-"$label"-*."$ext" | tail -n +$((KEEP + 1)) | xargs -r rm --
done
log "backup ok: $name ($(du -h "$BACKUPS/$name.dump" | cut -f1))"
