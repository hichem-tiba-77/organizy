# Shared by the homelab scripts (sourced, not run).
#
#   ~/organizy/app       clone of this repo, at the deployed commit
#   ~/organizy/.env      this machine's settings (names: .env.example)
#   ~/organizy/backups   nightly backups
#   ~/organizy/deployed  the commit that is running
set -euo pipefail

HOME_DIR=${ORGANIZY_HOME:-$HOME/organizy}
APP=$HOME_DIR/app
BACKUPS=$HOME_DIR/backups
DEPLOYED=$HOME_DIR/deployed
LOCAL_URL=${ORGANIZY_LOCAL_URL:-http://127.0.0.1:3000}

log() { echo "$(date '+%F %T') $*"; }

# compose <commit> <args...>: the stack as that commit describes it.
compose() {
  local commit=$1
  shift
  IMAGE_TAG="sha-${commit:0:7}" docker compose --project-directory "$APP" \
    --env-file "$HOME_DIR/.env" \
    -f "$APP/docker-compose.yml" -f "$APP/docker-compose.homelab.yml" "$@"
}

healthy() {
  curl -fsS --max-time 10 "$LOCAL_URL/health" 2>/dev/null | grep -q '"database":"ok"'
}

# One Telegram message to Hichem. Off until ~/organizy/telegram.env has
# TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID. Never prints them.
alert() {
  log "ALERT: $1"
  [ -f "$HOME_DIR/telegram.env" ] || return 0
  (
    . "$HOME_DIR/telegram.env"
    # The URL holds the token: given on stdin, so it never shows in `ps`.
    printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$TELEGRAM_BOT_TOKEN" |
      curl -fsS --max-time 15 -o /dev/null -K - \
        --data-urlencode "chat_id=$TELEGRAM_CHAT_ID" --data-urlencode "text=Organizy: $1"
  ) || log "the alert could not be sent"
}
