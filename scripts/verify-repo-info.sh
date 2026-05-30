#!/usr/bin/env bash
# Preflight guard: ensure src/generated/repo-info.ts exists and exports the
# expected symbols before tsc / vite / CI run. Attempts a regeneration once;
# fails LOUDLY with remediation instructions if the file is still missing or
# malformed.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FILE="$ROOT/src/generated/repo-info.ts"
REL="src/generated/repo-info.ts"

print_help() {
  cat >&2 <<EOF

✗ Missing generated module: @/generated/repo-info ($REL)

This file is auto-generated and must exist before TypeScript / Vite compile.
It is intentionally git-ignored so each build/CI run produces fresh metadata.

To regenerate locally:
    npm run gen:repo-info
    # or directly:
    bash scripts/regen-repo-info.sh

In CI, ensure this step runs BEFORE \`tsc\` / \`vite build\`:
    - run: bash scripts/regen-repo-info.sh
    - run: bash scripts/verify-repo-info.sh

If regeneration itself failed, inspect scripts/bump-version.sh output above.
EOF
}

if [[ ! -f "$FILE" ]]; then
  echo "↻ $REL missing — attempting regeneration…" >&2
  bash "$ROOT/scripts/regen-repo-info.sh" >&2 || true
fi

if [[ ! -f "$FILE" ]]; then
  print_help
  exit 1
fi

missing=()
for sym in REPO_OWNER REPO_NAME BUILD_SHA BUILD_TIMESTAMP BUILD_BRANCH; do
  if ! grep -q "export const $sym" "$FILE"; then
    missing+=("$sym")
  fi
done

if (( ${#missing[@]} > 0 )); then
  echo "✗ $REL is malformed — missing exports: ${missing[*]}" >&2
  print_help
  exit 1
fi

echo "✓ $REL OK"
