#!/usr/bin/env bash
# Ratchet audit: fails when raw `supabase.auth.get*` call sites exceed the
# baseline in src/test/no-raw-auth-getsession.test.ts, and prints a
# categorized report (getUser/getSession vs other get*) with exact callsites
# for any new offenders.
#
# Usage:  bash scripts/ci-auth-ratchet-audit.sh
#
# Artifacts:
#   audit/raw-auth-callsites.current.txt   — sorted current file list
#   audit/raw-auth-callsites.diff.txt      — diff vs committed snapshot
#   audit/raw-auth-callsites.report.txt    — categorized report
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p audit

SNAPSHOT="audit/raw-auth-callsites.snapshot.txt"
CURRENT="audit/raw-auth-callsites.current.txt"
DIFF="audit/raw-auth-callsites.diff.txt"
REPORT="audit/raw-auth-callsites.report.txt"

BASELINE=$(grep -oE 'AUDIT_BASELINE\s*=\s*[0-9]+' src/test/no-raw-auth-getsession.test.ts | grep -oE '[0-9]+')

# Same filter the in-test guardrail uses.
EXCLUDE='src/lib/auth-boot\.ts|src/lib/auth\.tsx|src/integrations/supabase/auth-attacher\.ts|src/integrations/supabase/auth-middleware\.ts|src/integrations/supabase/server-fn-headers\.ts|src/lib/admin-guard\.ts'

# File-level list (one path per offending file) — used for baseline / diff.
# Scoped to getUser/getSession to match the in-test guardrail; Category B
# (other get*) is reported but does not gate the ratchet.
rg -l 'supabase\.auth\.(getSession|getUser)\b' src/ \
  | grep -vE "$EXCLUDE" \
  | sort > "$CURRENT"

# Line-level hits — used for the categorized report.
HITS_CRITICAL=$(rg -n 'supabase\.auth\.(getSession|getUser)\b' src/ | grep -vE "$EXCLUDE" || true)
HITS_OTHER=$(rg -n 'supabase\.auth\.get[A-Z][A-Za-z]*\b' src/ \
  | grep -vE 'supabase\.auth\.(getSession|getUser)\b' \
  | grep -vE "$EXCLUDE" || true)

COUNT_FILES=$(wc -l < "$CURRENT" | tr -d ' ')
COUNT_CRITICAL=$(printf '%s\n' "$HITS_CRITICAL" | grep -c . || true)
COUNT_OTHER=$(printf '%s\n' "$HITS_OTHER" | grep -c . || true)

{
  echo "═══ Auth ratchet categorized report ═══"
  echo "Baseline (files):        $BASELINE"
  echo "Current files affected:  $COUNT_FILES"
  echo "Raw getUser/getSession:  $COUNT_CRITICAL"
  echo "Other auth.get* calls:   $COUNT_OTHER"
  echo
  echo "── Category A: getUser / getSession (HIGH PRIORITY) ──"
  if [ -n "$HITS_CRITICAL" ]; then
    printf '%s\n' "$HITS_CRITICAL" | sed 's/^/  /'
  else
    echo "  (none)"
  fi
  echo
  echo "── Category B: other supabase.auth.get* (LOW PRIORITY) ──"
  if [ -n "$HITS_OTHER" ]; then
    printf '%s\n' "$HITS_OTHER" | sed 's/^/  /'
  else
    echo "  (none)"
  fi
} > "$REPORT"

echo "═══ Ratchet audit ═══"
echo "Baseline:                $BASELINE"
echo "Current files affected:  $COUNT_FILES"
echo "  • getUser/getSession:  $COUNT_CRITICAL hit(s)"
echo "  • other auth.get*:     $COUNT_OTHER hit(s)"
echo "Full report:             $REPORT"

if [ ! -f "$SNAPSHOT" ]; then
  echo "ℹ️  No snapshot at $SNAPSHOT — seeding it now."
  cp "$CURRENT" "$SNAPSHOT"
fi

if command -v diff >/dev/null 2>&1; then
  diff -u "$SNAPSHOT" "$CURRENT" > "$DIFF" || true
else
  { comm -23 "$SNAPSHOT" "$CURRENT" | sed 's/^/-/'; comm -13 "$SNAPSHOT" "$CURRENT" | sed 's/^/+/'; } > "$DIFF"
fi

ADDED=$(grep -E '^\+[^+]' "$DIFF" | wc -l | tr -d ' ')
REMOVED=$(grep -E '^-[^-]' "$DIFF" | wc -l | tr -d ' ')

echo "Files added since snapshot:   $ADDED"
echo "Files removed since snapshot: $REMOVED"

if [ "$ADDED" -gt 0 ]; then
  echo
  echo "❌ New raw supabase.auth.get* call sites detected:"
  # Surface the exact line:col for each newly-added file so reviewers can jump
  # straight to the offending callsite.
  grep -E '^\+[^+]' "$DIFF" | sed 's/^+//' | while read -r f; do
    [ -z "$f" ] && continue
    echo "  + $f"
    rg -n 'supabase\.auth\.get[A-Za-z]*\b' "$f" | sed 's/^/      /'
  done
fi

if [ "$COUNT_FILES" -gt "$BASELINE" ]; then
  echo
  echo "❌ Ratchet REGRESSION: $COUNT_FILES > baseline $BASELINE"
  echo "See $DIFF and $REPORT for details."
  exit 1
fi

if [ "$ADDED" -gt 0 ]; then
  echo
  echo "❌ Ratchet snapshot has new entries; update $SNAPSHOT only if intentional."
  exit 1
fi

echo "✅ Ratchet audit green (count ≤ baseline, no new files)."
