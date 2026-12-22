#!/usr/bin/env bash
# Install OBS Control into Streonor / StreamDock and restart it.
set -euo pipefail

PLUGIN="com.juanpena.obscontrol.sdPlugin"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$PLUGIN"
DEST="$HOME/Library/Application Support/HotSpot/StreamDock/plugins"

[ -d "$SRC" ] || { echo "missing $PLUGIN - run: python3 build-icons.py"; exit 1; }
[ -f "$SRC/icons/icons-index.js" ] || { echo "icon pack not built - run: python3 build-icons.py"; exit 1; }
[ -d "$DEST" ] || { echo "Streonor plugin folder not found at $DEST"; exit 1; }

APP=""
for candidate in "Streonor" "StreamDock"; do
  if [ -d "/Applications/$candidate.app" ]; then APP="$candidate"; break; fi
done

WAS_RUNNING=0
if [ -n "$APP" ] && pgrep -qx "$APP"; then
  WAS_RUNNING=1
  echo "quitting $APP..."
  osascript -e "quit app \"$APP\"" || true
  for _ in $(seq 1 20); do pgrep -qx "$APP" || break; sleep 0.5; done
  pkill -x "$APP" 2>/dev/null || true
  sleep 1
fi

echo "installing to $DEST/$PLUGIN"
rm -rf "${DEST:?}/$PLUGIN"
cp -R "$SRC" "$DEST/$PLUGIN"

if [ "$WAS_RUNNING" = 1 ]; then
  echo "reopening $APP..."
  open -a "$APP"
fi

echo "done - add a CTD OBS Control action to a key"
