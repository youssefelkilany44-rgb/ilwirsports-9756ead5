<!-- source: phase-e/lg (2026-10-23_02:32) -->
claimed_by: none
heartbeat: -
# Lane HP: status (only this lane writes here)

status: converged (5 of 5 closed)
tasks: 5/5 (T110, T111, T112, T113, T114)
last_commit: T190 commit
focused_tests: PASS — 022-hp-docs 15/15, 022-hp-health 5/5, 022-hp-deprecated-webhook-param 11/11.
tsc --noEmit: clean.

## Closed

| Task | What changed | Commit |
|---|---|---|
| T110 | Two runbook citations did not resolve: `membership-billing.functions.ts:503` is an unrelated `switch_required` branch (the card-only line is **704**), and `entry-checkout.server.ts:146` is the comment saying the parameter is deliberately **absent** (at **148**) — the old text claimed the opposite. Both fixed and pinned by a test that reads the cited line. Runbook declared canonical; `docs/HITPAY_GO_LIVE.md` and `docs/ai/HITPAY_PRODUCTION_CUTOVER.md` now say they are entry points. Ledger F1 carries `HITPAY_LIVE_*`, not `WIP HITPAY`. | `ca8a8f41a` |
| T111 | `docs/hitpay-live-checklist.md` — six gates, dashboard steps, lowercase `HITPAY_MODE=live`, Publish + `/version.json`, RM 1 card test, refund, membership test, rollback, and a "what is NOT verified" section. | `ca8a8f41a` |
| T112 | `/admin/payments-health` was already correct (mode + per-environment presence + shared-var warning, no mutation). Pinned: no insert/update/delete, no mode setter, no secret value in the markup. | this commit |
| T113 | The flip prompt already reads the checklist and stays gated on Phase D exit. | `ca8a8f41a` |
| T114 | `docs/hitpay-latest.md` — ten sections, every claim sourced to an official HitPay page with its own "last modified" date. Raised and closed NEW-TASK **T190** (deprecated `webhook` parameter). Folded the findings back into the flip prompt. | this commit |

## T114 — what the research found, and what it did not

The blocker said this needed a live read of the official docs and that "a wrong webhook event name is a silent
money bug". That was right, and it is why the document cites per-page last-modified dates rather than
asserting a single "as of" for everything.

**Nothing found that changes `src/lib/hitpay-mode.ts` or the webhook route.** Hosts, the `X-BUSINESS-API-KEY`
header, the form-encoded body with `X-Requested-With`, the `Hitpay-Signature` HMAC-SHA256-over-raw-body
verification, and the `hitpay-event-object` / `hitpay-event-type` headers all match. The salt resolution is
**ahead** of the documented model — the docs describe one salt per environment, and the repo resolves
several per-endpoint salts from a comma-separated `HITPAY_{MODE}_WEBHOOK_SALT` with the API salt last,
pinned by `hitpay-multi-endpoint-salt-017.test.ts`. Keep it; the docs are the ones catching up.

**One code-level finding: the deprecated `webhook` parameter (T190).** Three create sites sent
`webhook: ${origin}/api/public/webhooks/hitpay` in the form body. HitPay now documents that parameter as
deprecated and "should not be used"; delivery is configured only under Developers → Webhook Endpoints. An
ignored parameter is harmless today and a trap tomorrow: the line reads like the thing that delivers the
event, so removing or renaming the dashboard endpoint would leave code that looks correct while every payment
silently stops confirming. Removed from all three bodies, with a comment at each naming the dashboard path.
Also dropped the 4th `origin` parameter of `startQuotedStorePayment` — it existed only to build that URL, and
a dead parameter is an invitation to rebuild the deprecated thing through it.

The signature change broke `src/test/commerce-payment.test.ts` (8 call sites, TS2554). That is the useful
part of dropping the parameter rather than leaving it: `tsc --noEmit` found every caller, including a test
written years before this lane existed. A dead parameter would have compiled silently.

**Two findings that are not code but change what the owner can be promised:**

1. **A Malaysian sandbox cannot test a card.** The global "Sandbox Testing" table says use `4242 4242 4242
   4242`; the Malaysia table marks `card` sandbox = **No**, and so does Singapore's. The two tables
   contradict each other, and the conservative reading is that nobody has card sandbox. `fpx` and `duitnow`
   are No as well. So the live checklist's "Card, FPX and DuitNow on" describes three things verifiable only
   in production, one RM 1 charge at a time. Both readings are written down in the doc rather than picking
   one and hoping.
2. **Rate limits are now published** — 400 req/min general, 70 req/min on payment creation — with an
   explicit instruction to use webhooks rather than polling. No polling loops exist in this repo, so this is
   a note, not a task.

**New official tooling, recorded but deliberately not installed.** The HitPay CLI (`@hit-pay/cli`, beta
v0.1.0) can `hitpay listen` (tunnel + auto-register an endpoint) and `hitpay trigger` (a **signed** payload,
which is the one thing no unit test here can do end to end). There is also an MCP server (`npx hitpay-mcp`),
a Claude Code plugin (`hit-pay/claude-code-plugin`) and agent skills (`npx skills add hit-pay/agent-skills`).
None is a project dependency, so none was added — Phase B forbids it. They are owner conveniences and the
flip prompt now mentions the CLI's webhook commands as an optional local step. The repo's own
`.claude/skills/hitpay/` stays the in-repo skill.

## NEW-TASK raised

| Task | What | Status |
|---|---|---|
| T190 | Stop sending the deprecated `webhook` parameter on payment-request creation; drop the dead `origin` parameter it fed. | Closed in this lane, appended under "Phase R — appended". |

Per T114's own rule this became a NEW-TASK rather than an in-lane edit, because it touches the callers of
`hitpay-mode.ts`. It is a three-line deletion plus comments, so it is closed here rather than left as an open
row for a later phase.

## REQUESTS to other lanes

- none

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- TIER PERK IDEA: payment rails are not tiered. The only defensible hook is **saved card for renewals** —
  Elite/Pro may store a card for one-tap renewal, Free/Plus re-enter each cycle. Requires a HitPay
  recurring-billing change and an explicit owner decision. Proposal only.

## Blockers

- none.
- `git fetch origin main` unavailable in this shell → base SHA UNVERIFIED.
