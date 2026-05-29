#!/usr/bin/env bash
# Write public/version.json with a build identifier.
# Used by the app to detect new deploys without hardcoded version strings.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/detect-paths.sh"

SHA="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
TS="$(date +%s)"
cat > "$ROOT/public/version.json" <<EOF
{
  "build": "$SHA",
  "timestamp": $TS,
  "branch": "$GIT_BRANCH"
}
EOF
echo "  ↳ public/version.json: build=$SHA ts=$TS"
