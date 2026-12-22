#!/usr/bin/env bash
# Run the newest version of `main`. The server asks for it (a timer, every 10
# minutes), so GitHub needs no key to this machine: this repo is public.
#   deploy.sh          only when main has a new commit with images
#   deploy.sh --force  again, even if nothing changed (e.g. after editing .env)
#
# A new version: back up, start it, check /health. If it isn't healthy, the
# previous version is started again and an alert goes out. Its database changes
# stay: going back on those is a restore (restore.sh).
. "$(dirname "$0")/common.sh"

exec 9>"$HOME_DIR/.deploy.lock"
flock -n 9 || exit 0

git -C "$APP" fetch -q origin main
new=$(git -C "$APP" rev-parse origin/main)
old=$(cat "$DEPLOYED" 2>/dev/null || true)
failed=$(cat "$HOME_DIR/failed" 2>/dev/null || true)
if [ "${1:-}" != --force ]; then
  [ "$new" = "$old" ] && exit 0
  [ "$new" = "$failed" ] && exit 0 # tried, unhealthy: wait for a fix on main
fi

for image in backend frontend; do
  # Not there yet: CI is still building it. The next run tries again.
  docker pull -q "ghcr.io/hichem-tiba-77/organizy-$image:sha-${new:0:7}" >/dev/null 2>&1 || {
    log "no $image image for ${new:0:7} yet"
    exit 0
  }
done

if [ -n "$old" ]; then ORGANIZY_LOCKED=1 "$APP/homelab/backup.sh" pre-deploy; fi
git -C "$APP" checkout -q --detach "$new"
log "starting ${new:0:7} (was ${old:0:7})"
if compose "$new" up -d --wait --wait-timeout 180 --remove-orphans && healthy; then
  echo "$new" >"$DEPLOYED"
  log "deployed ${new:0:7}"
  # Old images only: volumes are never pruned.
  docker image prune -af --filter "until=720h" --filter "label=org.opencontainers.image.source=https://github.com/hichem-tiba-77/organizy" >/dev/null
  exit 0
fi

echo "$new" >"$HOME_DIR/failed"
if [ -z "$old" ]; then
  alert "version ${new:0:7} did not start, and there is no older one"
  exit 1
fi
git -C "$APP" checkout -q --detach "$old"
# Not `migrate`: the older code doesn't know the newer database version.
if compose "$old" up -d --wait --wait-timeout 180 --no-deps db backend frontend && healthy; then
  alert "version ${new:0:7} did not start; back on ${old:0:7}"
else
  alert "DOWN: version ${new:0:7} did not start, and neither does ${old:0:7}"
fi
exit 1
