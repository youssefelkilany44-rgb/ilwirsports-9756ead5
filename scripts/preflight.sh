#!/usr/bin/env bash
# Self-healing preflight for native asset / build pipelines.
# Fails loudly with a remediation hint. No silent skips.
#
# Usage: source it from another script (so exports are inherited) OR run standalone.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/detect-paths.sh"

fail() {
  echo ""
  echo "✗ FAIL: $1"
  echo "  → $2"
  exit 1
}

echo "▶ Preflight (repo: $GIT_REMOTE @ $GIT_BRANCH)"
echo "  ROOT=$ROOT"
echo "  WEB_DIR=$WEB_DIR_REL"

# 1. Node >= 22
NODE_MAJOR="$(node -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/')"
if [[ -z "$NODE_MAJOR" ]]; then
  fail "Node is not installed" "Install Node 22+ (see .nvmrc)."
fi
if (( NODE_MAJOR < 22 )); then
  fail "Node $NODE_MAJOR is too old (need >= 22)" "Run: nvm install \$(cat .nvmrc) && nvm use"
fi
echo "  ✓ Node $(node -v)"

# 2. Deps installed
if [[ ! -d "$ROOT/node_modules" ]]; then
  echo "  ↻ node_modules missing — running npm ci"
  ( cd "$ROOT" && npm ci --no-audit --no-fund ) || fail "npm ci failed" "Check package-lock.json + npm registry access."
fi
echo "  ✓ Dependencies present"

# 3. Capacitor major-version alignment
get_pkg_major() {
  node -p "(require('$ROOT/node_modules/$1/package.json').version||'0').split('.')[0]" 2>/dev/null || echo ""
}
CLI_MAJOR="$(get_pkg_major @capacitor/cli)"
CORE_MAJOR="$(get_pkg_major @capacitor/core)"
AND_MAJOR="$(get_pkg_major @capacitor/android)"
IOS_MAJOR="$(get_pkg_major @capacitor/ios)"
echo "  Capacitor: cli=$CLI_MAJOR core=$CORE_MAJOR android=$AND_MAJOR ios=$IOS_MAJOR"
for v in "$CORE_MAJOR" "$AND_MAJOR" "$IOS_MAJOR"; do
  if [[ -n "$v" && -n "$CLI_MAJOR" && "$v" != "$CLI_MAJOR" ]]; then
    fail "Capacitor major-version drift detected" "Align @capacitor/* to the same major in package.json."
  fi
done
echo "  ✓ Capacitor versions aligned"

# 4. Source icon
[[ -f "$SOURCE_ICON" ]] || fail "Source icon missing at public/icon-1024.png" "Drop a square PNG ≥1024×1024 into public/icon-1024.png."
ICON_BYTES="$(wc -c < "$SOURCE_ICON")"
(( ICON_BYTES > 1024 )) || fail "Source icon looks empty ($ICON_BYTES bytes)" "Replace public/icon-1024.png with a real PNG."
echo "  ✓ public/icon-1024.png ($ICON_BYTES bytes)"

# 5. Manifest
[[ -f "$MANIFEST" ]] || fail "Dynamic PWA manifest handler missing" "Restore src/routes/manifest[.]webmanifest.ts."
grep -q 'createFileRoute("/manifest.webmanifest")' "$MANIFEST" \
  || fail "PWA manifest identity changed" "Keep the existing /manifest.webmanifest URL for installed apps."
grep -q 'application/manifest+json' "$MANIFEST" \
  || fail "PWA manifest MIME missing" "Serve application/manifest+json from the public route."
echo "  ✓ Dynamic manifest route contract present (runtime validation in CI)"

# 6. Web build present (build if missing)
if [[ ! -f "$WEB_DIR/index.html" ]]; then
  echo "  ↻ $WEB_DIR_REL/index.html missing — running npm run build"
  ( cd "$ROOT" && npm run build ) || fail "npm run build failed" "Inspect the Vite build output above."
fi
[[ -f "$WEB_DIR/index.html" ]] || fail "$WEB_DIR_REL/index.html still missing after build" "Confirm public/index.html exists (native shell) and webDir matches build output."
echo "  ✓ $WEB_DIR_REL/index.html present"

echo "✓ Preflight passed"
