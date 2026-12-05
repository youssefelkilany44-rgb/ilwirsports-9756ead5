#!/bin/bash
# Pre-push unit-test gate: block pushes that add NEW test failures vs origin/main.
#
# Mirrors the per-PR review gate's semantics on the pusher's own machine, at
# zero cost (no CI minutes): run the fast standard suite plus every test file
# the branch touched, on HEAD and on origin/main, diff the sorted FAIL lines,
# and fail the push only when HEAD introduces failures the base does not have.
# A baseline that is already red on main never blocks a push by itself.
#
# Bypass once:   ILWIR_SKIP_PREPUSH_GATE=1 git push   (or: git push --no-verify)
# Installed by:  scripts/install-git-hooks.mjs (chained into the pre-push hook)
set -u

if [ "${ILWIR_SKIP_PREPUSH_GATE:-0}" = "1" ]; then
  echo "pre-push gate: ILWIR_SKIP_PREPUSH_GATE=1 → skipping."
  exit 0
fi
if ! git rev-parse --git-dir >/dev/null 2>&1; then
  exit 0
fi

# Offline or no origin/main: never block a push for infrastructure reasons.
git fetch -q origin main 2>/dev/null || { echo "pre-push gate: origin/main unreachable, skipping (offline?)."; exit 0; }
BASE=$(git merge-base HEAD origin/main 2>/dev/null) || { echo "pre-push gate: no merge base with origin/main, skipping."; exit 0; }

# Standard fast suite (same list as the review gate) + tests this branch touched.
STANDARD="src/test/023-manage-format-view.test.tsx src/test/i18n-domain-files-structure.test.ts src/test/i18n-domain-coverage.test.ts src/test/i18n-no-missing-keys.test.ts src/test/i18n-locale-keys-after-en-spread.test.ts src/test/i18n-no-hardcoded-aria.test.ts"
CHANGED=$(git diff --name-only "$BASE"...HEAD -- 'src/test/*.test.ts' 'src/test/*.test.tsx' | tr '\n' ' ')
TESTS="$STANDARD $CHANGED"

run_fails() {
  # $1 = directory containing a checkout with node_modules available
  (cd "$1" && timeout 600 npx vitest run --project unit $TESTS 2>&1) \
    | grep -E "^ FAIL" | sort -u | cut -c1-200
}

echo "pre-push gate: running unit tests on HEAD..."
MINE=$(run_fails ".")

# Base run in a detached worktree, reusing this checkout's node_modules.
WT="$(mktemp -d /tmp/ilwir-pre-push-base.XXXXXX)"
cleanup() { git worktree remove --force "$WT" >/dev/null 2>&1; rm -rf "$WT"; }
trap cleanup EXIT
if ! git worktree add --detach "$WT" origin/main >/dev/null 2>&1; then
  echo "pre-push gate: could not create base worktree, skipping."
  exit 0
fi
if [ -d node_modules ] && [ ! -e "$WT/node_modules" ]; then
  ln -s "$(pwd)/node_modules" "$WT/node_modules" 2>/dev/null || true
fi
echo "pre-push gate: running unit tests on origin/main..."
BASE_FAILS=$(run_fails "$WT")

NEW=$(comm -13 <(printf '%s\n' "$BASE_FAILS" | sort -u) <(printf '%s\n' "$MINE" | sort -u) | sed '/^$/d')
if [ -n "$NEW" ]; then
  echo "✗ pre-push gate: this branch adds NEW unit-test failures vs origin/main:" >&2
  printf '%s\n' "$NEW" | sed 's/^/    /' >&2
  echo "  Fix them, or bypass once with ILWIR_SKIP_PREPUSH_GATE=1 git push." >&2
  exit 1
fi
echo "✓ pre-push gate: no new unit-test failures vs origin/main."
exit 0
