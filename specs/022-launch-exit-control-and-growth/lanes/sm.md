# Lane SM: status (only this lane writes here)

status: in progress (1 of 6 closed; T160, T161, T163-T165 not done)
tasks: 1/6 (T162)
last_commit: b7602feb9
focused_tests: PASS — 022-sm-session-mcp-matrix 12/12. Its initial red case showed
  host_create_session returned `status: created` when the RPC row read-back had no
  saved verified QR; the handler now refuses to return share links in that case.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T162 | Handler matrix covers create/paid QR read-back, edits, lock/reopen, messages/replay, paid removal/refund prompt, payment approval, check-in, cancellation, host seating, public/private share links, and delete eligibility. Paid creation now verifies the committed QR values before returning share links. | `b7602feb9` |

## REQUESTS to other lanes
- **T161 freshness** — product feed cache headers and the PDP React Query policy are outside SM-owned files. Parent root is implementing the changes; the new regression currently proves the feed body/ETag updates while `max-age=3600` and the PDP's cached 12900 price remains on the next mount.
- **T160 package retention** — `src/lib/store-variant-input.ts` and SQL are outside SM ownership. Parent root committed the authority fix in `a733feac5`; adopt it and rerun the regressions before closing T160.

## REQUESTS received (done?)
- **from lane S — package-slot collision:** mapped only the confirmed `23505` constraint to `package_slot_taken`; covered by the focused SM package test, pending the T160 task commit.
- **from lane S — omitted `package_id` means retain:** parent root owns the authority fix in `a733feac5`; adoption and integration verification remain pending.
- **from lane S — publish confirmation idempotency:** `store_publish_product_with_confirmation` now passes `confirm_token` as `idempotencyKey`; covered by the T160 focused test, pending its task commit.

## TIER PERK IDEAS (owner approves in Phase C)
- **TIER PERK IDEA:** Elite hosts could save a reusable session template (venue, format, capacity, and community settings) for recurring training nights; proposal only, with every new occurrence still going through the normal confirmation, payment, and roster rules.

## Blockers
- origin/main fetch failed: configured GitHub CLI credential helper executable is missing. Remote base UNVERIFIED.
- T161 shared cache changes and the SM typecheck slot are pending parent-root coordination; TSC is intentionally deferred until MCP and AD finish their assigned runs.

## CHECK-OUT 2026-10-22
- DID: T162 closed with a paid-QR read-back guard and a 12-case handler propagation matrix.
- EVIDENCE: red run returned `status: created` for a simulated persisted row with `payment_qr_url: null` and `payment_qr_verified: false`; after the guard, focused test passed 12/12.
- NOT DONE: T160, T161, T163-T165; no live sessions, live payment, production DB, deployed browser, push, or migration application.
- NEXT: integrate parent-owned package/cache fixes, finish store propagation and error mapping, add dry-run Phase D runners, then run the scoped audit and allowed typecheck slot.

## CHECK-IN 2026-10-22
- Owner assigned LG to another agent; SM claimed here in isolated worktree `workspace-move-recovery/phase-b-sm`, branch `phase-e/sm`.
- Existing specification and plan preserved. T160/T161 root; T162 handler matrix, T163 safe errors, T164 dry-run runners executed in disjoint files.
- Requests from S read before implementation: package-slot collision, omitted package retention, publish token identity.
- NOT DONE: T160-T165; no live run, push, production build or migration application.
