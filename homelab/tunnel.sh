#!/usr/bin/env bash
# Open the app without a VPN: https://<hostname> through the Cloudflare Tunnel
# that already runs on this machine (README, "Without a VPN").
#
#   homelab/tunnel.sh organizy.example.com
#
# Run it yourself, in a terminal: it asks for your sudo password. It refuses
# unless Cloudflare Access (the login page) already stands in front of the
# hostname, so the app is never open to everyone, not even for a minute.
. "$(dirname "$0")/common.sh"

host=${1:?the hostname, e.g. organizy.example.com}
[[ $host =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] || { echo "Not a hostname: $host" >&2; exit 2; }
config=${CLOUDFLARED_CONFIG:-/etc/cloudflared/config.yml}

# Everything but the app's name and icons must lead to the login page.
for path in / /login /health /api/spaces /icons/../api/spaces; do
  to=$(curl -sS --max-time 20 --path-as-is -o /dev/null -w '%{redirect_url}' "https://$host$path" || true)
  if ! [[ $to =~ ^https://[a-z0-9-]+\.cloudflareaccess\.com/ ]]; then
    echo "STOP: https://$host$path doesn't ask for the Cloudflare login yet. Nothing was changed." >&2
    exit 1
  fi
done
log "the Cloudflare login is in front of $host"

if grep -qF "hostname: $host" "$config"; then
  log "the tunnel already knows $host"
else
  new=$(mktemp --suffix=.yml)
  trap 'rm -f "$new"' EXIT
  # Before the last rule, the catch-all (a rule with no hostname).
  awk -v host="$host" -v url="$LOCAL_URL" '
    /^[[:space:]]*-[[:space:]]*service:/ && !done {
      print "  - hostname: " host; print "    service: " url; done = 1
    }
    { print }' "$config" >"$new"
  grep -qF "hostname: $host" "$new" || { echo "STOP: no catch-all rule in $config" >&2; exit 1; }
  cloudflared tunnel --config "$new" ingress validate
  backup=$config.bak-$(date +%Y%m%d-%H%M%S)
  sudo cp -p "$config" "$backup"
  # In one detached job: when you are connected through this very tunnel, the
  # restart cuts your terminal, and the way back must still happen.
  sudo cp "$new" "$config.new"
  sudo systemd-run --quiet --collect --unit=organizy-tunnel-switch bash -c "
    cat '$config.new' >'$config' && rm -f '$config.new'
    systemctl restart cloudflared && sleep 5 && systemctl is-active --quiet cloudflared && exit 0
    cat '$backup' >'$config'; systemctl restart cloudflared; exit 1"
  log "tunnel restarting (old settings: $backup)"
fi

# The backend only accepts changes sent from addresses it knows.
if ! grep -qE "^ALLOWED_ORIGINS=(.*,)?https://$host(,.*)?$" "$HOME_DIR/.env"; then
  sed -i "s|^ALLOWED_ORIGINS=.*|&,https://$host|" "$HOME_DIR/.env"
  compose "$(cat "$DEPLOYED")" up -d --wait --no-deps backend
fi
log "done: open https://$host"
