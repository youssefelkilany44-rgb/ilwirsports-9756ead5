#!/usr/bin/env bash
# Shared path/environment detection for ILWIR build scripts.
# Source this from any script: `source "$(dirname "$0")/lib/detect-paths.sh"`
#
# Sets (all absolute or repo-relative, never workspace/owner-specific):
#   ROOT          — repo root
#   WEB_DIR       — Capacitor webDir (from capacitor.config.ts, fallback dist/client)
#   ANDROID_DIR   — $ROOT/android
#   IOS_DIR       — $ROOT/ios
#   ASSETS_DIR    — $ROOT/assets (staging for @capacitor/assets)
#   SOURCE_ICON   — $ROOT/public/icon-1024.png
#   MANIFEST      — $ROOT/src/routes/manifest[.]webmanifest.ts (public URL stable)
#   GIT_REMOTE    — current `origin` URL (informational only; never used as a path)
#   GIT_BRANCH    — current branch (CI: $GITHUB_REF_NAME; local: git rev-parse)
#
# Never references repo owner, repo name, workspace ID, or absolute runner paths.

# Repo root: prefer git, fall back to script-relative
if ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"; then
  :
else
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
fi
export ROOT

# webDir from capacitor.config.ts (regex grep — no node runtime needed at preflight time)
if [[ -f "$ROOT/capacitor.config.ts" ]]; then
  WEB_DIR_REL="$(grep -E 'webDir:' "$ROOT/capacitor.config.ts" | head -n1 | sed -E 's/.*webDir:[[:space:]]*"([^"]+)".*/\1/')"
fi
WEB_DIR_REL="${WEB_DIR_REL:-dist/client}"
WEB_DIR="$ROOT/$WEB_DIR_REL"
export WEB_DIR WEB_DIR_REL

ANDROID_DIR="$ROOT/android"
IOS_DIR="$ROOT/ios"
ASSETS_DIR="$ROOT/assets"
SOURCE_ICON="$ROOT/public/icon-1024.png"
MANIFEST="$ROOT/src/routes/manifest[.]webmanifest.ts"
export ANDROID_DIR IOS_DIR ASSETS_DIR SOURCE_ICON MANIFEST

GIT_REMOTE_RAW="$(git -C "$ROOT" config --get remote.origin.url 2>/dev/null || echo "<no-remote>")"
# Strip embedded credentials before logging (https://user:token@host/path -> https://host/path)
GIT_REMOTE="$(echo "$GIT_REMOTE_RAW" | sed -E 's#(https?://)[^@]+@#\1#')"

# `git rev-parse --abbrev-ref HEAD` prints "HEAD" on STDOUT *and* exits non-zero when
# HEAD is unresolvable (shallow or partial deploy checkout). Written as
# $(cmd || echo "<no-branch>") that captures BOTH, so GIT_BRANCH became the
# two-line value "HEAD\n<no-branch>". This value is interpolated into
# public/version.json and src/generated/repo-info.ts, and a newline inside a
# JSON/TS string literal makes both unparseable — production shipped a
# version.json that no JSON.parse could read. Capture first, then decide.
if [[ -n "${GITHUB_REF_NAME:-}" ]]; then
  GIT_BRANCH="${GITHUB_REF_NAME%%$'\n'*}"
  if [[ -z "$GIT_BRANCH" || "$GIT_BRANCH" == "HEAD" ]]; then
    GIT_BRANCH="<no-branch>"
  fi
else
  GIT_BRANCH_RAW="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null)" || GIT_BRANCH_RAW=""
  GIT_BRANCH="${GIT_BRANCH_RAW%%$'\n'*}"

  # If unresolvable or detached HEAD, try name-rev, branch -a --contains, or checked-in version.json
  if [[ -z "$GIT_BRANCH" || "$GIT_BRANCH" == "HEAD" ]]; then
    DETACHED_NAME="$(git -C "$ROOT" name-rev --name-only HEAD 2>/dev/null || true)"
    DETACHED_NAME="${DETACHED_NAME%%$'\n'*}"
    DETACHED_NAME="$(echo "$DETACHED_NAME" | sed -E -e 's#^(remotes/)?origin/##' -e 's#[~^][0-9]+$##')"
    if [[ -n "$DETACHED_NAME" && "$DETACHED_NAME" != "undefined" && "$DETACHED_NAME" != "HEAD" ]]; then
      GIT_BRANCH="$DETACHED_NAME"
    fi
  fi
  if [[ -z "$GIT_BRANCH" || "$GIT_BRANCH" == "HEAD" ]]; then
    BRANCH_CONTAINS="$(git -C "$ROOT" branch -a --contains HEAD 2>/dev/null | grep -v 'HEAD' | head -n1 | sed -E -e 's/^[ *]*//' -e 's#^(remotes/)?origin/##' || true)"
    if [[ -n "$BRANCH_CONTAINS" ]]; then
      GIT_BRANCH="$BRANCH_CONTAINS"
    fi
  fi
  if [[ -z "$GIT_BRANCH" || "$GIT_BRANCH" == "HEAD" ]]; then
    if [[ -f "$ROOT/public/version.json" ]]; then
      EXISTING_BRANCH="$(grep -E '"branch":' "$ROOT/public/version.json" 2>/dev/null | sed -E 's/.*"branch":[[:space:]]*"([^"]+)".*/\1/')"
      if [[ -n "$EXISTING_BRANCH" && "$EXISTING_BRANCH" != "<no-branch>" ]]; then
        GIT_BRANCH="$EXISTING_BRANCH"
      fi
    fi
  fi
  if [[ -z "$GIT_BRANCH" || "$GIT_BRANCH" == "HEAD" ]]; then
    GIT_BRANCH="<no-branch>"           # detached or unresolvable HEAD is not a branch
  fi
fi
export GIT_REMOTE GIT_BRANCH



# Shared bash hardening for any sourcing script
set -euo pipefail
trap 'echo "✗ FAIL at ${BASH_SOURCE[0]:-script}:${LINENO}: $BASH_COMMAND" >&2' ERR
