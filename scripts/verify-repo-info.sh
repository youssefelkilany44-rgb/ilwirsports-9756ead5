#!/usr/bin/env bash
# CI guard: ensure src/generated/repo-info.ts exists and exports the expected
# symbols before tsc/vite run. Regenerates if missing; fails loudly only if
# regeneration produces no usable file.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FILE="$ROOT/src/generated/repo-info.ts"

if [[ ! -f "$FILE" ]]; then
  echo "repo-info.ts missing — regenerating…"
  bash "$ROOT/scripts/regen-repo-info.sh" || true
fi

if [[ ! -f "$FILE" ]]; then
  echo "✗ src/generated/repo-info.ts could not be created" >&2
  exit 1
fi

for sym in REPO_OWNER REPO_NAME BUILD_SHA; do
  if ! grep -q "export const $sym" "$FILE"; then
    echo "✗ $sym missing from repo-info.ts" >&2
    exit 1
  fi
done

echo "✓ repo-info.ts OK"
