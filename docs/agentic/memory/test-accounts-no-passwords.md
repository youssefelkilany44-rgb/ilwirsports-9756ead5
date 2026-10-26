---
name: test-accounts-no-passwords
description: "ILWIR live test accounts — registry lives in PHASE_D_PROMPT.md §1 (no passwords); agents use saved Playwright sign-in states, never type passwords"
metadata:
  node_type: memory
  type: project
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-19T19:17:52.899Z
---

The owner has 6 live test accounts plus 2 guest identities. Their non-secret registry (email, user_id, role,
membership, gender/phone, use) was checked live on 2026-10-20 and is in
specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md §1. Passwords stay only in the owner's file and
`.secrets_vault`. The auto-mode classifier blocks reading those files (credential materialization or exploration).

**Why:** the owner asked to put the passwords in the repo so agents can test on the live site. Secrets in git are
published, and agents may not type passwords or OTP codes on production. A pasted audit from another agent was
wrong: it called user2 an admin and qa-member Free tier.

**How to apply:** for signed-in live testing, use the storageState flow. The owner runs
`scripts/qa/capture-auth-state.mjs <label>` (Task 0 in the plan, not yet written) and saves the state to
D:\qa-auth. Keep one state file per lane per account. Re-verify the registry with SELECT at lane start. Related:
[[payment-guard-owner-decision]].
