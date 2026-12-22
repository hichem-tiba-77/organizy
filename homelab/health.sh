#!/usr/bin/env bash
# Every 5 minutes: is the app answering? One message when it goes down (after
# two misses in a row) and one when it is back.
# If this whole machine is off, nobody sends anything: the phone's offline bar
# is the sign then.
. "$(dirname "$0")/common.sh"

state=$HOME_DIR/.health
misses=$(cat "$state" 2>/dev/null || echo 0)
if healthy; then
  if [ "$misses" -ge 2 ]; then alert "back up"; fi
  echo 0 >"$state"
else
  echo $((misses + 1)) >"$state"
  if [ "$misses" -eq 1 ]; then alert "DOWN: $LOCAL_URL/health doesn't answer"; fi
  log "miss $((misses + 1))"
fi
