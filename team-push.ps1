# team-push.ps1 — one-command push for ANY agent or human (Windows/PowerShell).
# Usage:  .\team-push.ps1 "commit message"
# Fetches first, never force-pushes, shows what it will push.
# Codex's sandbox blocks :443 — Codex COMMITS locally, then a networked agent
# (Claude / Youssef) runs this to relay. See AGENT_RESUME_GUIDE.md §TEAM OF ONE.
param([string]$Msg = "chore: sync work")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "== fetching origin/main =="
git fetch origin main

if (git status --porcelain) {
  Write-Host "== staging + committing working-tree edits =="
  git add -A
  git commit -m $Msg
} else {
  Write-Host "== working tree clean; pushing existing local commits =="
}

$ahead = [int](git rev-list --count origin/main..HEAD)
if ($ahead -eq 0) { Write-Host "nothing to push — HEAD == origin/main"; exit 0 }

Write-Host "== $ahead commit(s) to push =="
git log --oneline origin/main..HEAD
Write-Host "== pushing =="
git push origin main
Write-Host ("== done: origin/main = " + (git rev-parse --short HEAD) + " ==")
