# T-014-334 private draft recovery (2026-09-27)

Status: SOURCE_PARTIAL / LOCAL_TESTED. Not deployed or release acceptance.
Input commit: 089d724307e75607c65c56740195d62e3aa29f88.
Worktree/branch: repair-runtime-0924 / repair/runtime-0924 (PR15).

## Reproduction and repair

- Three mounted real-auth-boot regressions failed before the repair: sign-out
  did not rerender a consumer because the state object was mutated in place;
  an older initial session read could replace a newer sign-in; a transition
  between render and subscription was missed. Immutable snapshots, event
  precedence and a post-subscription snapshot read fix these without adding
  another Supabase auth listener. A failed session read remains UNKNOWN.
- The admin/onboarding AuthBootGate independently reproduced the same
  render-to-subscription readiness gap. A post-subscription snapshot read now
  prevents that shell remaining on its loader after readiness already arrived.
- Actor revision changes on sign-out or actor changes, not token refresh. It
  resets private PDP/checkout memory even when A -> B -> A is batched into one
  React render. Storage cleanup runs before publishing the confirmed state.
- Actor-scoped sessionStorage retains a same-actor PDP draft across reloads,
  including variant, quantity and exact input text. Old values-only drafts
  remain readable; unavailable variants and invalid quantities are not restored.
  Quotes and server validation, not these local drafts, authorize purchasing.
- Sign-out/account changes clear kit drafts and opaque guest checkout payloads.
  Unrelated storage is preserved. Storage denial cannot block authentication.
  Confirmed previous actor is checked as well as the persisted actor marker.
- Only the explicit guest PDP support-login action marks a single draft for
  transfer. The marker contains its storage key/time, not another copy of the
  private values. It expires after15 minutes, rejects future/invalid timestamps,
  and is consumed on the first confirmed login. Unrelated login transfers nothing.
- Guest checkout renders the same non-private shell on SSR/initial hydration,
  then restores the tab draft after auth confirmation. Unknown auth offers a
  reload retry, not a sign-in wall. Account changes remount shipping/payment
  memory. Missing/expired/wrong-product drafts block quote/payment and link to
  configuration even if an old quote remains cached. No printed text in URLs.

## Executed verification

- Final 28-file auth/PDP/checkout/personalization regression selection:192 passed,
  one pre-existing skipped non-auth500 test in auth-flow.test.ts. No new skips.
  Zero failed tests. Final JSON report:
  `%TEMP%/ilwir-draft-recovery-tests.json`. An earlier run emitted Happy-DOM
  fetch-abort teardown warnings; no failed assertion in the passing selections.
- Added failed-session-response, hydration and shell-race controls. Before
  the AuthBootGate repair, its new regression failed1/4; final selection passes.
  HydrateRoot restores YUSUF/07 without
  onRecoverableError; this is a DOM harness, not deployed browser proof.
- Mounted PDP tests use real size/quantity/name/number controls and restore
  them after unmount/remount. Explicit support-login, account-switch clearing,
  and live/preview matching-quote-plus-gift submission pass.
- Storage tests cover same-actor refresh, unrelated-key preservation,
  A/B/A, one-time explicit transfer, unrelated login, expiry/future/malformed
  intent, explicit sign-out while guest, and storage denial/recovery.
- Disposable PGlite: `node scripts/verify-store-preview-lines-migration.cjs`
  passed staff/actor boundaries, distinct prints, atomic add, cart CAS,
  rollback, frozen receipt and replay refusal. No SQL changed or applied here.
- Final post-shell-repair TypeScript `node node_modules/typescript/bin/tsc
  --noEmit` passed (exit0). Final Vite client/SSR/Nitro build passed with raw
  child status0 and signal null; log `%TEMP%/ilwir-draft-recovery-build-final.log`.
  The earlier build was deliberately
  stopped at its verified child PID before the shell-race repair, not counted
  as a passing build. The final build retains route-export/chunk/Framer Motion/
  node:crypto compatibility/Nitro warnings; this is not a zero-warning claim.
  This build's generated version.json metadata was inspected and restored to
  the original tracked contents; no source changes are hidden in that restore.
  Final `git diff --check` passed.

React reference for snapshot behavior: [useState object identity and updates](https://react.dev/reference/react/useState).

## NOT DONE / next

- Real375px/RTL/keyboard/back-navigation geometry and complete S23-S28 browser
  matrix remain open; T-014-334 is not marked done. Browser tab duplication is
  not a cross-tab handoff guarantee; this is deliberately tab-scoped storage.
  Existing `scripts/qa/final-store-browser-check.mjs` only records measurements;
  it has no failing acceptance assertions and must not be counted as a gate.
- T-014-335 manufacturing/inspection/no-restock enforcement is still next after
  remaining334 acceptance. No manufacturing or refund change in this slice.
- D1/D2/preview161500 SQL remain UNAPPLIED. Target PostgreSQL17, real policy/
  concurrency, provider settlement, inbox/device and S01-S32 remain unproven.
- TestSprite candidate execution remains blocked by undeployed source and V3
  frontend environment selection; do not test stale production as this change.
- No main merge, production SQL, Publish, live HitPay, or paid testing/CI.

## Skills

| Skill | Invoked how | Effect |
|---|---|---|
| react-testing | Read SKILL.md | Red/green mounted hooks, real form controls and hydration assertions |
| codex-orchestration | Read installed plugin SKILL.md | Existing root/branch and single-writer limits; no automatic expensive planner or new worker |
| testsprite-verify | Read project-root skill; CLI version/auth preflight | CLI0.6.0 and auth verified; V3 ignored target-url and absent MCP leave the undeployed candidate unverified |

Existing014 spec/plan/tasks remain the implementation contract. No new spec
cycle or claimed slash-command invocation. Acceptance stays partial.
