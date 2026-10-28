# Spec 025 — the four decisions only Yusuf can make

> Written 2026-10-29. Everything here is a **question with a recommended default**, not a decision.
> S003 and S004 are money paths: no code changes until the owner answers (spec 025 rule).
> When he answers, append the answer to `docs/agentic/OWNER_DECISIONS_2026-10-26.md` §C with the date,
> tick the matching row in `tasks.md`, and only then write the test.

Answer template at the bottom. One line per question is enough.

---

## S003 — should a bulk product update be bound to the plan the owner previewed?

**True today.** `store_bulk_update_products` applies on a boolean `confirm=true`
(`src/lib/store-order-ops.server.ts` — guard at :530, confirm gate at :589). Between the preview and the
apply, another staff member (or the owner in another tab) can change a price. The bulk update then
overwrites it with no warning. The `diff_hash` tools in the same file already refuse this way; bulk
update is the exception.

**Question.** May a bulk price/publish plan carry a **plan hash** that must still match at apply time,
refusing with `stale_preview` and writing nothing when any product in the plan changed in between?

**Recommended: yes.** It is the same rule S013 and S015 already use, it costs one extra field in the
preview response, and the failure mode it removes is a silent price overwrite — the most expensive
mistake in the store.

**If yes.** `storeBulkUpdateProducts` returns `plan_hash` from the preview; apply requires it; mismatch
returns `{ ok: false, code: "stale_preview" }` before any write. Products with `refused_reasons` are
still skipped, not failed. Tests: `src/test/025-bulk-update-binding.test.ts` (mismatch refuses, nothing
written; unchanged plan applies; refused rows still skipped). The existing 22 bulk tests must stay green.

**If no.** Nothing changes; the risk is recorded here and in the audit.

---

## S004 — should a refund need a token bound to the amount the owner previewed? (money path)

**True today.** `store_refund_order` applies on a boolean `confirm=true`
(`src/lib/store-order-ops.server.ts` — preview at :358–363, confirm gate at :412). The preview shows
`refund_cents`, but the confirm does not check that the amount or the order is unchanged. Two existing
guards still hold: the idempotency key (a replay returns the recorded result) and the
`guard_refund_claim` ceiling trigger (it cannot exceed the paid amount).

**Question.** Must a refund confirm carry a token bound to **order + amount + idempotency key**, so a
confirm prepared for RM 50 cannot execute a refund that is now RM 500?

**Recommended: yes.** The ceiling trigger prevents over-refunding, not mis-refunding. The token is the
only thing that proves the human saw the number that will leave the account. HitPay stays sandbox.

**If yes.** Preview returns `refund_token`; confirm requires it; a different amount or order returns
`{ ok: false, code: "stale_preview" }` with no provider call. Replay with the same key still returns the
recorded result (must not regress). `@/lib/refund/refund-order` and every HitPay call stay untouched.
Tests: extend `src/test/022-w4-store-refund-replay.test.ts`; `022-s-refund-ceiling.pglite.test.ts` stays
green.

**If no.** Nothing changes; the residual risk is "preview said one number, confirm executed another".

---

## S005 — what is the exact article publication rule?

**True today.** `store_set_article_status` accepts `published` or `scheduled` with only a readiness ≥ 60
gate (`src/lib/mcp/tools/store-set-article-status.ts` — guard :39, readiness :102). There is no preview,
no confirm token, and no per-slot check. `AGENTS.md` says editorial articles publish **by drip** — one
per slot via `published_at` — and never by a direct status change.

**Question.** Two parts:

1. When a second article targets a slot that is already taken, should the call be **refused**
   (recommended) or should it **queue** the article for the next free slot?
2. Does `scheduled` also need a confirm token, or is the drip slot check enough?

**Recommended:** refuse a taken slot with `slot_taken`, and require a confirm token for **both**
`published` and `scheduled`. Refusing keeps the queue honest — a silent re-slot moves an article the
owner already approved to a date he never saw. The token is the same one S013/S015 use.

**If yes.** `store_set_article_status` gains a preview step returning the target slot and a token;
`published`/`scheduled` without it is refused; a taken slot returns `slot_taken` and writes nothing.
Session story pages (spec 023) keep their own rule and are **not** changed.
Tests: `src/test/025-article-status-drip.test.ts`; `s019-article-tools.test.ts` (7) and
`022-mcp-store-articles.test.ts` (7) stay green.

**If no.** Nothing changes, and the audit finding stays open with the owner's reason recorded.

---

## S014 — may a `store_manager` import, retry, attach media, or read feed status?

**True today.** The store is split in two:

| Tool group | Guard | Who |
|---|---|---|
| import, retry, attach-media, feed, JSON-LD | `requireAdmin` (`src/lib/mcp/tools/_admin.ts`) | admin only |
| the rest of the store tools | `STORE_ROLES` (`src/lib/mcp/tools/_staff.ts:34`) | admin + store_manager |

`STORE_ROLES` already includes `store_manager`, so the split is a deliberate-looking fact that was
never written down.

**Question.** Should a `store_manager` be able to run an import, retry a failed import, attach media, or
read feed status?

**Recommended: no for import and retry, yes for attach-media and feed status.** Import and retry write
the catalogue from an external source and can create products nobody priced; that stays admin. Attaching
media to a product that already exists and reading whether a feed delivered are day-to-day store work
and do not change money or publication state.

**If yes (partly or fully).** The guard on each tool moves to `STORE_ROLES` (or stays), and
`src/test/025-store-role-matrix.test.ts` pins the full matrix — one row per tool, the roles allowed, and
a negative case per role. That test is the record; it must fail before the guards change.

**If no.** Nothing changes; the matrix test pins today's split as intentional.

---

## Answer template

```
S003 bulk plan hash:            YES / NO        (recommended YES)
S004 refund token:              YES / NO        (recommended YES)
S005 taken slot:                REFUSE / QUEUE  (recommended REFUSE)
S005 scheduled needs token:     YES / NO        (recommended YES)
S014 store_manager import:      YES / NO        (recommended NO)
S014 store_manager retry:       YES / NO        (recommended NO)
S014 store_manager attach:      YES / NO        (recommended YES)
S014 store_manager feed status: YES / NO        (recommended YES)
```
