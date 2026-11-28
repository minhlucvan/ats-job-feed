#!/usr/bin/env bash
# Copy the shared engine from ../src into mcp/lib (run before testing or publishing).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p lib/sources
cp ../src/util.js ../src/parse.js ../src/feed.js lib/
cp ../src/sources/index.js lib/sources/index.js
echo "synced engine into mcp/lib"
