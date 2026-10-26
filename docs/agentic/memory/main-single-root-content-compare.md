---
name: main-single-root-content-compare
description: "origin/main has a single root disjoint from older branches; find unmerged work by file content, not commit ancestry"
metadata:
  node_type: memory
  type: reference
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-19T17:47:39.035Z
---

`origin/main` of youssefelkilany44-rgb/ilwirsports-9756ead5 is single-rooted (Lovable re-rooted it). Branches from
before ~2026-10-06 share no ancestry with it, so `git rev-list origin/main..branch` reports ~16–17k "unmerged" commits
for every old branch, and `git merge-base` returns nothing. To find scattered/unfinished work, compare **file content**:
for each changed file, compare `git hash-object <worktree>/<file>` with `git rev-parse origin/main:<file>`.

The 2026-10-20 triage table is in specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md §D0.
Related: [[git-credential-override]].
