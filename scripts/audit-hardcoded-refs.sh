#!/usr/bin/env bash
# Scan workflows, scripts, package.json, and capacitor config for hardcoded
# repo/owner identifiers and forbidden secret usage. Writes a Markdown
# report to $1 (default: audit-report.md) and exits non-zero on any hit.
#
# Transfer-proof: discovers its own repo root via git; no literals.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/detect-paths.sh
source "$SCRIPT_DIR/lib/detect-paths.sh"

OUT="${1:-$ROOT/audit-report.md}"
TARGETS=(
  ".github/workflows"
  "scripts"
  "package.json"
  "capacitor.config.ts"
)

# Patterns that MUST never appear (legacy identifiers + forbidden secret refs).
# Each entry: "label|regex"
PATTERNS=(
  "Legacy owner literal|youssefelkilany44-rgb"
  "Legacy repo literal|ilwirsports-70948ebc"
  "Hardcoded runner workspace path|/home/runner/work/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+"
  "Forbidden GITHUB_REPOSITORY secret use|secrets\.GITHUB_REPOSITORY"
  "Hardcoded github.com owner/repo URL|github\.com[/:]+[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+(\.git)?"
)

# Allowlist: lines/files where a github.com URL is OK (docs links to upstream
# packages, action references like actions/checkout@v4, etc.).
# Keep this list short and explicit.
ALLOWLIST_REGEX='actions/(checkout|setup-node|setup-java|upload-artifact)@|android-actions/setup-android@|oven-sh/setup-bun@|github\.com/actions/|github\.com/[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+/(blob|tree|releases|issues|wiki|pull|compare)|deno\.land|nodejs\.org|developer\.mozilla\.org'

mkdir -p "$(dirname "$OUT")"
{
  echo "# Hardcoded repo/owner audit"
  echo
  echo "- Generated: $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
  echo "- Repo (informational only): \`$GIT_REMOTE\`"
  echo "- Scan targets: \`${TARGETS[*]}\`"
  echo
} > "$OUT"

TOTAL_HITS=0
for entry in "${PATTERNS[@]}"; do
  LABEL="${entry%%|*}"
  REGEX="${entry##*|}"

  # Use rg if present, else grep -r. Exclude the audit script itself (it
  # defines the very patterns we scan for).
  if command -v rg >/dev/null 2>&1; then
    RAW="$(cd "$ROOT" && rg -n --no-heading -g '!scripts/audit-hardcoded-refs.sh' -e "$REGEX" "${TARGETS[@]}" 2>/dev/null || true)"
  else
    RAW="$(cd "$ROOT" && grep -RnE --exclude='audit-hardcoded-refs.sh' "$REGEX" "${TARGETS[@]}" 2>/dev/null || true)"
  fi

  # Filter allowlist
  FILTERED="$(echo "$RAW" | grep -vE "$ALLOWLIST_REGEX" || true)"
  # Drop empty lines
  FILTERED="$(echo "$FILTERED" | sed '/^[[:space:]]*$/d')"

  HITS=0
  if [[ -n "$FILTERED" ]]; then
    HITS="$(echo "$FILTERED" | wc -l | tr -d ' ')"
  fi
  TOTAL_HITS=$((TOTAL_HITS + HITS))

  {
    echo "## $LABEL"
    echo
    echo "- Pattern: \`$REGEX\`"
    echo "- Hits: **$HITS**"
    echo
    if [[ "$HITS" -gt 0 ]]; then
      echo '```'
      echo "$FILTERED"
      echo '```'
      echo
    fi
  } >> "$OUT"
done

{
  echo "---"
  echo
  echo "**Total hits: $TOTAL_HITS**"
} >> "$OUT"

echo "▶ Audit report: $OUT"
echo "▶ Total hits: $TOTAL_HITS"

if (( TOTAL_HITS > 0 )); then
  echo "✗ FAIL: hardcoded repo/owner identifiers reintroduced — see $OUT"
  exit 1
fi
echo "✓ Clean — no hardcoded repo/owner identifiers."
