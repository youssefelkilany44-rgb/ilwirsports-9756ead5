---
name: git-credential-override
description: How to make git fetch/push authenticate on this PC (repo helper points at a missing gh.exe)
metadata:
  node_type: memory
  type: reference
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-19T11:35:18.176Z
---

Git is PortableGit at `D:\workbuddy\WorkBuddyAI\resources\vendor\PortableGit\cmd` (not on PATH). The configured
credential helper is `C:\Program Files\GitHub CLI\gh.exe auth git-credential`, which does not exist, so
fetch/push fail with "terminal prompts disabled". Git Credential Manager has cached GitHub creds; override
without touching config:

`$env:GIT_CONFIG_PARAMETERS = "'credential.helper'='' 'credential.helper'='manager'"` (the `''` must be quoted;
`GIT_CONFIG_VALUE_0=""` does not work because PowerShell drops empty env vars). Also set
`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`. The pre-push guard inherits it.

Use the worktree's own vitest (`node node_modules/vitest/vitest.mjs run …`); `npx vitest` resolves the parent
folder's vitest and fails on missing happy-dom. Related: [[payment-guard-owner-decision]].
