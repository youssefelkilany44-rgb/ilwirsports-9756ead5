#!/usr/bin/env bash
# Ratchet audit: fails when raw `supabase.auth.get*` call sites exceed the
# baseline in src/test/no-raw-auth-getsession.test.ts, and prints which files
# changed since the last snapshot.
#
# Usage:  bash scripts/ci-auth-ratchet-audit.sh
#
# Produces two artifacts:
#   audit/raw-auth-callsites.current.txt   — sorted current call sites
#   audit/raw-auth-callsites.diff.txt      — diff vs the committed snapshot
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p audit

SNAPSHOT="audit/raw-auth-callsites.snapshot.txt"
CURRENT="audit/raw-auth-callsites.current.txt"
DIFF="audit/raw-auth-callsites.diff.txt"

BASELINE=$(grep -oE 'AUDIT_BASELINE\s*=\s*[0-9]+' src/test/no-raw-auth-getsession.test.ts | grep -oE '[0-9]+')

# Same filter the in-test guardrail uses.
EXCLUDE='src/lib/auth-boot\.ts|src/lib/auth\.tsx|src/integrations/supabase/auth-attacher\.ts|src/integrations/supabase/auth-middleware\.ts|src/integrations/supabase/server-fn-headers\.ts|src/lib/admin-guard\.ts'

rg -l 'supabase\.auth\.(getSession|getUser)\b' src/ \
  | grep -vE "$EXCLUDE" \
  | sort > "$CURRENT"

COUNT=$(wc -l < "$CURRENT" | tr -d ' ')

echo "═══ Ratchet audit ═══"
echo "Baseline: $BASELINE"
echo "Current:  $COUNT"

if [ ! -f "$SNAPSHOT" ]; then
  echo "ℹ️  No snapshot at $SNAPSHOT — seeding it now."
  cp "$CURRENT" "$SNAPSHOT"
fi

# Diff vs snapshot — surfaces both removals (good) and new offenders (bad).
if command -v diff >/dev/null 2>&1; then
  diff -u "$SNAPSHOT" "$CURRENT" > "$DIFF" || true
else
  # Fallback: comm-based diff (POSIX) — same +/- prefix shape.
  { comm -23 "$SNAPSHOT" "$CURRENT" | sed 's/^/-/'; comm -13 "$SNAPSHOT" "$CURRENT" | sed 's/^/+/'; } > "$DIFF"
fi

ADDED=$(grep -E '^\+[^+]' "$DIFF" | wc -l | tr -d ' ')
REMOVED=$(grep -E '^-[^-]' "$DIFF" | wc -l | tr -d ' ')

echo "Files added since snapshot:   $ADDED"
echo "Files removed since snapshot: $REMOVED"

if [ "$ADDED" -gt 0 ]; then
  echo
  echo "❌ New raw supabase.auth.get* call sites detected:"
  grep -E '^\+[^+]' "$DIFF" | sed 's/^+/  + /'
fi

if [ "$COUNT" -gt "$BASELINE" ]; then
  echo
  echo "❌ Ratchet REGRESSION: $COUNT > baseline $BASELINE"
  echo "See $DIFF for full diff."
  exit 1
fi

if [ "$ADDED" -gt 0 ]; then
  echo
  echo "❌ Ratchet snapshot has new entries; update $SNAPSHOT only if intentional."
  exit 1
fi

echo "✅ Ratchet audit green (count ≤ baseline, no new files)."
