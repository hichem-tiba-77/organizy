#!/usr/bin/env bash
# Prove that a backup can be restored: load it into a throwaway Postgres (in
# memory, no network, removed at the end) and compare the rows of every table.
#   restore-check.sh [backup.dump]     default: the newest one
# Needs only Docker. Never touches the running app or its database.
. "$(dirname "$0")/common.sh"

dump=${1:-$(ls -1t "$BACKUPS"/organizy-*.dump | head -1)}
counts=${dump%.dump}.counts
box=organizy-restore-test-$$
finish() {
  local code=$?
  docker rm -f "$box" >/dev/null 2>&1 || true
  [ "$code" -eq 0 ] || alert "restore check FAILED for $(basename "$dump")"
}
trap finish EXIT

docker run -d --name "$box" --network none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=organizy_restore_test \
  postgres:17-alpine >/dev/null
for _ in $(seq 60); do
  # Over TCP: the image's first, temporary server only listens on a socket.
  docker exec "$box" pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 1
done

docker exec -i "$box" pg_restore -U postgres -d organizy_restore_test \
  --no-owner --no-privileges --exit-on-error <"$dump"
got=$(docker exec -i "$box" psql -U postgres -d organizy_restore_test -Atq <"$(dirname "$0")/count-rows.sql")

if ! diff "$counts" <(echo "$got"); then
  log "the rows differ from when it was made (or its .counts file is missing)"
  exit 1
fi
rows=$(echo "$got" | awk -F'|' '{n += $2} END {print n}')
log "restore ok: $(basename "$dump"), $(echo "$got" | wc -l) tables, $rows rows"
