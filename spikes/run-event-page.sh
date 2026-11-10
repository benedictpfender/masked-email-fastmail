#!/bin/sh
# Runs the four event-page scenarios in parallel headless Firefox instances (web-ext run).
# Usage: spikes/run-event-page.sh <work-dir>   (the server must already be running)
set -eu
WORK=$1
HERE=$(cd "$(dirname "$0")" && pwd)
for s in S1 S2 S3 S4; do
  rm -rf "$WORK/$s" && cp -R "$HERE/event-page" "$WORK/$s"
  echo "var SCENARIO = '$s';" > "$WORK/$s/config.js"
  npx web-ext run --source-dir "$WORK/$s" --arg=-headless --no-reload --no-input > "$WORK/$s.log" 2>&1 &
done
wait
