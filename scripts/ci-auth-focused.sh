#!/usr/bin/env bash
# Focused CI: runs only the auth-migration + __uid call-site tests plus typecheck.
# Reports any new failures vs the previous ratchet baseline (38 raw-auth files).
#
# Usage:  bash scripts/ci-auth-focused.sh
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "═══ 1/3  TypeScript typecheck ═══"
bunx tsc --noEmit
TC=$?

echo
echo "═══ 2/3  Focused auth + ratchet suite ═══"
bunx vitest run \
  src/test/no-raw-auth-getsession.test.ts \
  src/test/cold-start-flash.test.ts \
  src/test/error-recovery-extras.test.tsx \
  src/test/api-error-handling.test.ts \
  src/test/is-auth-error-shapes.test.ts \
  src/test/auth-recovery-e2e.test.ts \
  src/test/rls-profiles-policies.test.ts \
  src/test/rls-session-chat-lifecycle.test.ts \
  src/test/security-regression.test.ts
TS=$?

echo
echo "═══ 3/3  Ratchet drift vs baseline ═══"
BASELINE=$(grep -oE 'AUDIT_BASELINE\s*=\s*[0-9]+' src/test/no-raw-auth-getsession.test.ts | grep -oE '[0-9]+')
CURRENT=$(grep -rln "supabase\.auth\.getSession\|supabase\.auth\.getUser" src \
  --include='*.ts' --include='*.tsx' \
  | grep -v node_modules \
  | grep -v src/integrations/supabase/ \
  | grep -v src/test/ \
  | grep -v src/lib/auth-boot \
  | grep -v src/lib/require-auth-client \
  | wc -l | tr -d ' ')
echo "Baseline raw-auth files: $BASELINE"
echo "Current  raw-auth files: $CURRENT"

if [ "$CURRENT" -gt "$BASELINE" ]; then
  echo "❌ Ratchet REGRESSION: $CURRENT > $BASELINE"
  exit 1
fi

if [ $TC -ne 0 ] || [ $TS -ne 0 ]; then
  echo "❌ Typecheck or focused tests failed (tsc=$TC tests=$TS)"
  exit 1
fi
echo "✅ Focused auth CI green (typecheck + tests + ratchet ≤ baseline)"
