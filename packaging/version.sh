#!/usr/bin/env bash
# The plugin's version: manifest.json is the only place it's written.
set -euo pipefail
cd "$(dirname "$0")/.."
sed -n 's/^ *"Version": *"\([0-9][0-9.]*\)".*/\1/p' com.juanpena.obscontrol.sdPlugin/manifest.json | head -1
