# Lane HP: status (only this lane writes here)

status: in progress (4 of 5 closed; T114 is research)
tasks: 4/5 (T110, T111, T112, T113)
last_commit: ca8a8f41a
focused_tests: PASS — 022-hp-docs 15/15, 022-hp-health 5/5.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T110 | Two runbook citations did not resolve: `membership-billing.functions.ts:503` is an unrelated `switch_required` branch (the card-only line is **704**), and `entry-checkout.server.ts:146` is the comment saying the parameter is deliberately **absent** (at **148**) — the old text claimed the opposite. Both fixed and pinned by a test that reads the cited line. Runbook declared canonical; `docs/HITPAY_GO_LIVE.md` and `docs/ai/HITPAY_PRODUCTION_CUTOVER.md` now say they are entry points. Ledger F1 carries `HITPAY_LIVE_*`, not `WIP HITPAY`. | `ca8a8f41a` |
| T111 | `docs/hitpay-live-checklist.md` — six gates, dashboard steps, lowercase `HITPAY_MODE=live`, Publish + `/version.json`, RM 1 card test, refund, membership test, rollback, and a "what is NOT verified" section. | `ca8a8f41a` |
| T112 | `/admin/payments-health` was already correct (mode + per-environment presence + shared-var warning, no mutation). Pinned: no insert/update/delete, no mode setter, no secret value in the markup. | this commit |
| T113 | The flip prompt already reads the checklist and stays gated on Phase D exit. | `ca8a8f41a` |

## NOT DONE

| Task | Why |
|---|---|
| T114 HitPay research | Needs a live read of the official docs (hosts, webhook events/signature, test cards, CLI, MCP connector, agent skills) and a `docs/hitpay-latest.md` with source URLs and access dates. Nothing here can be written from memory — a wrong webhook event name is a silent money bug. Phase D's flip gate depends on it. |

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: payment rails are not tiered. The only defensible hook is **saved card for renewals** —
  Elite/Pro may store a card for one-tap renewal, Free/Plus re-enter each cycle. Requires a HitPay
  recurring-billing change and an explicit owner decision. Proposal only.

## Blockers

- T114 needs network access to the official HitPay docs; the flip itself is owner-only and stays gated on
  Phase D = 100%.
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
