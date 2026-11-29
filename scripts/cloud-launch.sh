#!/usr/bin/env bash
# Launches one cloud session: scripts/cloud-launch.sh <log file> "<brief>"
# `claude --cloud` waits until the owner clicks «Дозволити один раз» in the consent dialog, and nothing
# can pre-approve it. So while the launch is still pending, a macOS notification reminds the owner:
# after 60 seconds, then every 3 minutes. The log holds the session URL, as before.
set -u
log=$1
brief=$2

notify() {
  osascript -e 'display notification "Агент чекає на «Дозволити один раз» для нової хмарної сесії." with title "Хмарна сесія чекає дозволу" sound name "Glass"' >/dev/null 2>&1
}

(sleep 60 && notify && while sleep 180; do notify; done) &
reminder=$!

script -q "$log" claude --cloud "$brief" </dev/null >/dev/null
status=$?

{ pkill -P "$reminder"; kill "$reminder"; wait "$reminder"; } 2>/dev/null
exit "$status"
