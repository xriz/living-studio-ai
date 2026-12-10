#!/bin/sh
# Installs all packages. Generated folders get the suffix .nosync so that iCloud Drive does not sync them.
# Run this instead of `npm install`, which would replace the node_modules link by a synced folder.
set -e
cd "$(dirname "$0")"
link() { # <parent> <name>
  ( cd "$1"; mkdir -p "$2.nosync"; [ -L "$2" ] || { rm -rf "$2"; ln -s "$2.nosync" "$2"; } )
}
link backend .venv
link frontend .next
( cd backend && uv sync )
# The real folder must still be called node_modules, otherwise ESLint and Turbopack treat packages as source code.
rm -rf frontend/node_modules frontend/.deps.nosync
( cd frontend && npm ci --no-fund && mkdir .deps.nosync && mv node_modules .deps.nosync/ && ln -s .deps.nosync/node_modules node_modules )
