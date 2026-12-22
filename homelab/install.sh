#!/usr/bin/env bash
# First install on a Linux machine with Docker (run as your normal user, in the
# docker group). Safe to run again: it never replaces .env or data.
#   bash install.sh https://<machine>.<tailnet>.ts.net
set -euo pipefail

origin=${1:?the https address the phone will open}
export ORGANIZY_HOME=${ORGANIZY_HOME:-$HOME/organizy}
mkdir -p "$ORGANIZY_HOME"
chmod 700 "$ORGANIZY_HOME"

[ -d "$ORGANIZY_HOME/app" ] ||
  git clone -q https://github.com/hichem-tiba-77/organizy.git "$ORGANIZY_HOME/app"
app=$ORGANIZY_HOME/app

if [ ! -f "$ORGANIZY_HOME/.env" ]; then
  umask 077
  cat >"$ORGANIZY_HOME/.env" <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
APP_PORT=3000
ALLOWED_ORIGINS=$origin
TZ=Africa/Algiers
ADMIN_PASSWORD_HASH=
EOF
  echo "Made $ORGANIZY_HOME/.env (random database password). Login is off until set-password.sh."
fi

mkdir -p ~/.config/systemd/user
cp "$app"/homelab/systemd/* ~/.config/systemd/user/
systemctl --user daemon-reload
"$app/homelab/deploy.sh" --force
systemctl --user enable --now organizy-deploy.timer organizy-backup.timer organizy-health.timer organizy-restore-check.timer
echo "Timers on. For them to run without a login: loginctl enable-linger $USER"
