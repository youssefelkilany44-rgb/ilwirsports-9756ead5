#!/usr/bin/env bash
# Wrapper that regenerates src/generated/repo-info.ts (and public/version.json)
# on demand. Safe to run locally — falls back gracefully when there is no
# GitHub remote / no CI environment.
#
# Usage:
#   ./scripts/regen-repo-info.sh
#
# Designed to be invoked from npm scripts ("prebuild", "predev") and from
# any CI step that needs repo-info present before tsc/vite runs.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "$SCRIPT_DIR/bump-version.sh"
