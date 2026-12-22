#!/usr/bin/env bash
# Choose the login password of the homelab app. Run it yourself, in your own
# terminal: it asks (nothing shows while typing), stores only the hash in
# ~/organizy/.env and restarts the app.
. "$(dirname "$0")/common.sh"

exec 9>"$HOME_DIR/.deploy.lock"
flock -w 900 9 # not in the middle of a deploy
commit=$(cat "$DEPLOYED")
# tee first, so the question shows right away. It prints the hash too: that is
# not the password, and only you see this terminal.
hash_line=$(compose "$commit" run --rm --no-deps -it migrate python -m app.cli hash-password |
  tee /dev/tty | tr -d '\r' | grep '^ADMIN_PASSWORD_HASH=')
umask 077
new=$(mktemp "$HOME_DIR/.env.XXXXXX")
grep -v '^ADMIN_PASSWORD_HASH=' "$HOME_DIR/.env" >"$new"
echo "$hash_line" >>"$new"
mv "$new" "$HOME_DIR/.env"
compose "$commit" up -d --wait --no-deps backend
log "password set"
