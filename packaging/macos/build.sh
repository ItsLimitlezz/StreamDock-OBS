#!/usr/bin/env bash
# Build dist/CTD-OBS-Control-<version>-macOS.pkg. Needs only the Xcode command line tools.
set -euo pipefail
cd "$(dirname "$0")/../.."

PLUGIN="com.juanpena.obscontrol.sdPlugin"
VERSION="$(packaging/version.sh)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p dist "$WORK/root"
rsync -a --exclude .DS_Store "$PLUGIN" "$WORK/root/"
xattr -cr "$WORK/root"

# The installer runs in the "current user's home" domain, so this path is under ~.
pkgbuild --root "$WORK/root" \
  --identifier com.juanpena.obscontrol.pkg \
  --version "$VERSION" \
  --install-location "/Library/Application Support/HotSpot/StreamDock/plugins" \
  --scripts packaging/macos/scripts \
  "$WORK/plugin.pkg"

sed "s/@VERSION@/$VERSION/g" packaging/macos/distribution.xml > "$WORK/distribution.xml"
productbuild --distribution "$WORK/distribution.xml" \
  --package-path "$WORK" --resources packaging/macos/resources \
  "dist/CTD-OBS-Control-$VERSION-macOS.pkg"
