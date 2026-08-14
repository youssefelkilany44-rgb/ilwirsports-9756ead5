#!/usr/bin/env bash
# team-push.sh — one-command push for ANY agent or human.
# Usage:  ./team-push.sh "commit message"
# Safe:   fetches first, refuses to force, shows the diff it will push.
# Works from anywhere that can reach GitHub (Claude Code, Youssef's terminal).
# Codex's sandbox blocks :443 — Codex should COMMIT locally, then a networked
# agent runs this to relay. See AGENT_RESUME_GUIDE.md §TEAM OF ONE.
set -euo pipefail
cd "$(dirname "$0")"

msg="${1:-chore: sync work}"

echo "== fetching origin/main =="
git fetch origin main

if [ -n "$(git status --porcelain)" ]; then
  echo "== staging + committing working-tree edits =="
  git add -A
  git commit -m "$msg"
else
  echo "== working tree clean; pushing existing local commits =="
fi

ahead="$(git rev-list --count origin/main..HEAD)"
if [ "$ahead" -eq 0 ]; then
  echo "nothing to push — HEAD == origin/main"
  exit 0
fi

echo "== $ahead commit(s) to push =="
git log --oneline origin/main..HEAD

echo "== pushing =="
git push origin main
echo "== done: origin/main = $(git rev-parse --short HEAD) =="
