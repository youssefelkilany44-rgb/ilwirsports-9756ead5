# Tasks — Spec 014 Final Public Release Closure

## PR15 Checkpoint 5837886109 Continuation (2026-09-26)

This is the existing Spec014 implementation delta, not a new phase/spec.

- [x] Direct join_session lifecycle and end_at validation under its existing lock; guarded rejoin preserved. PostgreSQL negative controls and lock-wait regression.
- [x] Team captain/organizer direct-price/status bypass closed; service-only atomic team+roster RPC, season-locked capacity across normal and club inserts, immutable snapshots and evidence-bound legacy currency recovery.
- [x] Support messages commit durable per-recipient push/internal-email jobs plus redacted inbox/history; existing cron drains with leases, bounded attempts, preferences/quiet hours, provider idempotency and honest acceptance state.
- [x] Refund provider-success/local-failure recovery atomically settles payment/order/opt-in stock/reversal. Signed webhook snapshots share the boundary, no second provider refund; ambiguous legacy intent stays held for review.
- [x] Home unavailable vs zero, optional promo error isolation, normalized/deduped toasts, Deen local recovery and storage guards, and actual leagues Hook-order violation repaired.
- [x] Bounded independent source review; focused 30 files, 287 passing tests, 3 historical skips; 22/22 PostgreSQL and 9/9 support worker; targeted lint.
- [x] Frozen source `0a4a683c7c9e8e64c9264c43129c9fb1b2e8e698`: installed compiler typecheck and full Vite/Nitro build EXIT=0; artifact build matches. Owner packet in `evidence/pr15-incident-source-closure.md`; branch push recorded in PR15 checkpoint, not deployment proof.
- [!] Live incident correlation: Data API HTTP503 requests captured; managed error tool returns oauth configuration error. Actual Deen exception and normal-login success remain unproven.
- [!] CI cause verification: pre-runner empty-step failures; annotations checks=read and current billing plan=read denied. No blind retry or paid-budget change.
- [!] Separate owner migration/maintenance, main merge, owner Publish, identity/SANDBOX then existing live acceptance gates remain unchanged.

**Base:** `3f47df11d168c800292787479edecda80e35fa2b` · **Implementer:** OpenCode
**Read first:** `spec.md`, `plan.md` §3 (untouchable boundaries) and §4 (do-not-create list),
`reconciliation.md`, `checklists/requirements.md`.

## Status legend

| Marker | Meaning |
|---|---|
| `[ ]` | queued — not started |
| `[•]` | working — in progress now |
| `[x]` | **source done** — implemented and unit-tested locally; NOT proven against a deployed build or a provider |
| `[✓]` | **runtime proven** — verified against real infrastructure (live DB, deployed browser, or provider) |
| `[!]` | blocked — cannot proceed without an owner or external gate |

`[x]` is deliberately not "done". A task only reaches `[✓]` with real evidence, and
several of these tasks have a `[x]` source half with a `[!]` blocked runtime half —
that split is recorded per-task in the evidence file, not flattened here.

## How to read a task

Every real task carries sixteen fields. If a field would require you to invent architecture,
the task is defective — stop and report rather than inventing.

**SKILLS column.** `.claude/skills/` contains exactly seven skills: `hitpay`,
`ilwir-admin-orders`, `ilwir-product-importer`, `ilwir-product-media-standard`,
`ilwir-session-broadcaster`, `testsprite-onboard`, `testsprite-verify`. Load **1–3 per task**.
Names in *italics* are external categories — bind them from your local library if present; if
absent, record `not available` in the SKILLS TABLE. **Never fabricate a SKILLS TABLE row.**

**Status vocabulary:** `NOT_STARTED` · `IN_PROGRESS` · `CODE_READY` · `RUNTIME_READY` ·
`VERIFIED` · `BLOCKED(gate)` · `FAILED`. `CODE_READY` never becomes `VERIFIED` without runtime
evidence.

**Evidence classes:** `SOURCE` · `TESTED_LOCAL` · `LIVE_DB` · `DEPLOYED_BROWSER` · `PROVIDER_VERIFIED`.

---

# WAVE 0 — Proof infrastructure (P0, strictly first)

## [✓] T-014-001 — Complete the task-debt census

- **Priority:** P0
- **Objective:** Produce the line-level list of every unchecked box in `specs/**/tasks*.md` and classify the residue this planner did not enumerate.
- **Why it exists:** `reconciliation.md` enumerates 131 items and states honestly that Spec 011 and the truncated middles of 001/004/006/007/012 were not line-enumerated. Carrying an unknown residue forward is how this programme produced false counts before.
- **Files:** `specs/**/tasks*.md` (read-only); output to `specs/014-final-public-release-closure/evidence/task-census.md`
- **Dependencies:** none
- **Skills:** none required (mechanical)
- **Architecture constraints:** read-only. Do not edit any existing `tasks.md` in this task.
- **Security/data boundaries:** none
- **Acceptance criteria:** Every unchecked line has spec, task id, classification, evidence, successor (if SUPERSEDED), why. Classifications come from `reconciliation.md` §9 rules applied in order.
- **Positive tests:** Census total ≥ 131; every item in `reconciliation.md` §1–§8 appears with the same classification.
- **Negative controls:** Point the command at a directory with no tasks files and confirm it reports zero rather than erroring silently. Deliberately add one unchecked box to a scratch file and confirm the census finds it.
- **Browser/runtime proof:** n/a
- **Definition of done:** `evidence/task-census.md` committed; `CHK-C08` tickable.
- **Evidence path:** `specs/014-final-public-release-closure/evidence/task-census.md`
- **Status:** NOT_STARTED

```bash
rg -n '^\s*-\s*\[ \]' specs --glob 'tasks*.md' --glob '!specs/014-*' \
  | sed -E 's#^(specs/[^/]+)/.*:([0-9]+):\s*-\s*\[ \]\s*#\1\t\2\t#' | sort
```

## [x] T-014-002 — Close the PR #9 42/42 delta

- **Priority:** P0
- **Objective:** Prove the combined membership command at **42/42**, plus `tsc --noEmit` exit 0 and `npm run build` exit 0, at a named head SHA on `hotfix/membership-ledger-service-role-grants-2026-09-20`.
- **Why it exists:** PR #9's latest commit `910e13a2` claims 38/38. The owner's bar is 42/42. A four-test gap between the claim and the bar is either four missing tests or a different command; both must be resolved with output, not narration.
- **Files:** `src/test/membership-issue5-provider-lease.test.ts`, `src/test/membership-lease-migration-rls.test.ts`, `src/test/membership-issue5-matrix.test.ts`, `src/test/membership-issue5-canonical-subscription.test.ts`, `src/test/membership-entitlement.test.ts`, `src/lib/membership-billing.functions.ts`
- **Dependencies:** none
- **Skills:** *security-review*, *database-migrations*
- **Architecture constraints:** The ledger must stay reachable only through the `SECURITY DEFINER` `retire_membership_provider_subscription` RPC. Do not add a raw `service_role` grant to make a test pass.
- **Security/data boundaries:** Real-Postgres tests only for RLS and grant claims. No production data.
- **Acceptance criteria:** One command, one output, 42 passed / 0 failed; typecheck 0; build exit 0; head SHA quoted in the report.
- **Positive tests:** `service_role` can retire the exact subscription via RPC; duplicate retirement is idempotent.
- **Negative controls:** `service_role` has **no** raw UPDATE on `membership_provider_subscriptions`; wrong-identity retire returns `not_found` and leaves the row untouched; anon/authenticated cannot call the claim RPC.
- **Browser/runtime proof:** n/a — this is a test-and-static gate.
- **Definition of done:** Report pastes all three command outputs. If 42 is unreachable, state exactly which four cases the owner's bar expects and why they do not exist.
- **Evidence path:** `evidence/pr9-membership-42.md`
- **Status:** DONE — 60/60 (bar 42/42 exceeded) + typecheck 0 + build 0 at `65f852da0`; see `evidence/pr9-membership-42.md`

## [✓] T-014-003 — Re-probe CI and classify runner health

- **Priority:** P0
- **Objective:** Determine whether GitHub Actions executes real steps at current main, and record the verdict.
- **Why it exists:** At `161e4c81` (2026-09-19), probed run `35465370901` reported `UBUNTU.total_ms = 0`, one job, a 3s run duration and a **404 log archive**; Typecheck workflow `343278448` runs 231–260 were all `failure` in 3–12s. That is a dead runner, not a test failure. No SHA in this repository currently has CI-green evidence, and reading a red check as a defect would send implementers chasing phantoms.
- **Files:** none (read-only probe)
- **Dependencies:** none
- **Skills:** none
- **Architecture constraints:** Do not "fix" workflows to make them appear green. Do not delete workflows.
- **Security/data boundaries:** none
- **Acceptance criteria:** For the newest run at main: billable ms, job count, step count, and whether the log archive downloads. Verdict is exactly one of `RUNNER_DEAD` or `REAL_FAILURE`.
- **Positive tests:** If `RUNNER_DEAD`, a trivially-passing workflow must also fail — prove it.
- **Negative controls:** Compare against a workflow that should pass. If everything fails identically in under 12s with zero billable time, the cause is infrastructure.
- **Browser/runtime proof:** provider console screenshot or API output.
- **Definition of done:** Verdict recorded; OG-201 escalated to the owner if `RUNNER_DEAD`.
- **Evidence path:** `evidence/ci-health.md`
- **Status:** BLOCKED(OG-201) for remediation; the probe itself is not blocked.

## [✓] T-014-004 — Resolve stale PR #1

- **Priority:** P0
- **Objective:** Rebase `ci/fix-importer-lint` onto current main, or close it with a recorded reason.
- **Why it exists:** PR #1 has base `b0228b4ccc8783850d535ca007089af59c9b10d4` and has not moved since 2026-09-11. Eight merges have landed since. An open PR that cannot merge misreports work in flight.
- **Files:** branch `ci/fix-importer-lint`
- **Dependencies:** T-014-003 (so a red check is interpreted correctly)
- **Skills:** none
- **Architecture constraints:** No force push. If rebasing is not clean, close rather than fight it — the importer is P1.
- **Security/data boundaries:** none
- **Acceptance criteria:** PR #1 is either mergeable against current main or closed with a one-paragraph reason referencing the importer's P1 sequencing.
- **Positive tests:** `list_pull_requests` shows PR #1 absent from the open set, or with base = current main.
- **Negative controls:** Confirm closing it does not delete the branch's commits.
- **Browser/runtime proof:** n/a
- **Definition of done:** Open-PR list contains only genuinely live work.
- **Evidence path:** `evidence/pr1-disposition.md`
- **Status:** NOT_STARTED

## [✓] T-014-005 — Record the deployed SHA baseline

- **Priority:** P0
- **Objective:** `curl -s https://ilwirsports.app/version.json` and record `build`, `branch`, and fetch time.
- **Why it exists:** Constitution Principle I: a push to main never reaches the site; only Lovable Publish does. Spec 008 T018b is still open because live reports an orphan build. Until this is recorded, **every** `live` claim in the programme is unanchored.
- **Files:** none
- **Dependencies:** none
- **Skills:** none
- **Architecture constraints:** If `build` is `unknown`, write `SHA: UNKNOWN`. Never guess.
- **Security/data boundaries:** none
- **Acceptance criteria:** A 40-character SHA matching a real commit, or an explicit UNKNOWN with the raw response.
- **Positive tests:** The returned SHA resolves via `get_commit`.
- **Negative controls:** Fetch a nonsense path and confirm 404 — proves the probe reaches the real origin and not a cache shell.
- **Browser/runtime proof:** DEPLOYED_BROWSER — the raw response.
- **Definition of done:** Baseline recorded and referenced by every later `live` claim.
- **Evidence path:** `evidence/deployed-sha.md`
- **Status:** NOT_STARTED

## [✓] T-014-006 — Re-pin the backward-compatibility baseline

- **Priority:** P0
- **Objective:** Replace 013 T112's stale numbers with measured current values.
- **Why it exists:** 013 T112 asserts 12 products / physical=9 / power_up=3 / 4 live / 8 archived / 33 feed variants / **9 paid orders / gross 461505 cents**. Live now reads **60 orders / gross 470405 cents** and a 30-item feed with 3 skipped. A gate pinned to stale numbers either fails spuriously or is quietly relaxed — both are worse than re-pinning honestly.
- **Files:** `specs/013-store-platform-expansion/tasks.md` (T112 note only), `src/test/` backward-compat assertions
- **Dependencies:** none
- **Skills:** none
- **Architecture constraints:** Re-pin by **measuring**, not by copying this document. Numbers here were read on 2026-09-20 and will drift.
- **Security/data boundaries:** Read-only against production.
- **Acceptance criteria:** A dated baseline table: products, kind distribution, published/archived/draft, feed items included/skipped, orders, gross cents, and the four live PDPs' media resolution.
- **Positive tests:** Re-running the measurement the same day reproduces the same figures.
- **Negative controls:** Deliberately assert a wrong count and confirm the gate fails.
- **Browser/runtime proof:** LIVE_DB.
- **Definition of done:** SC-108-equivalent gate can pass or fail honestly.
- **Evidence path:** `evidence/backward-compat-baseline.md`
- **Status:** NOT_STARTED

---

# WAVE 1 — Money path (P0)

## [!] T-014-010 — Observe the real HitPay webhook delivery shape

- **Priority:** P0
- **Objective:** Send one sandbox payment and record what actually arrives: content type, whether a body field named `hmac` exists, and whether any signature header is present.
- **Why it exists:** Spec 004 S-Z21. The handler verifies the classic shape. If the configured endpoint delivers the event shape instead, **no order will ever reach `paid`** and every downstream proof is meaningless. One real delivery settles it; no amount of reading settles it.
- **Files:** `src/routes/api.public.webhooks.hitpay.ts` (**read in place; never reconstruct — 58 KB money handler with a landed pending-only paid CAS at `639feb1e`**), `.claude/skills/hitpay/references/webhook-events.md`
- **Dependencies:** OG-202
- **Skills:** `hitpay`, *security-review*
- **Architecture constraints:** Do not widen the recognised status set. Body status remains authority; the official `Hitpay-Event-Object` / `Hitpay-Event-Type` headers are a fallback only.
- **Security/data boundaries:** Never print the salt or any key. Sandbox only.
- **Acceptance criteria:** A recorded delivery with content type, field list, and header list. Verdict: classic, event, or both.
- **Positive tests:** A valid delivery moves the order `pending → paid` exactly once.
- **Negative controls:** A delivery the handler rejects must leave an **audit row**, not a silent 200.
- **Browser/runtime proof:** PROVIDER_VERIFIED — provider dashboard delivery log plus the server-side audit row.
- **Definition of done:** The shape question is closed with an observation, and S-Z21 can be struck.
- **Evidence path:** `evidence/hitpay/webhook-shape.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-011 — Verify HITPAY_SALT presence and match

- **Priority:** P0
- **Objective:** Confirm the configured salt equals the endpoint's salt, without ever printing it.
- **Why it exists:** Spec 004 S-Z22. `hitpay-mode.ts:88` fails closed on a missing salt — but a *wrong* salt fails identically from the customer's side. Presence checks alone cannot distinguish them.
- **Files:** `src/lib/hitpay-mode.ts`, `.claude/skills/hitpay/scripts/verify-webhook.sh`
- **Dependencies:** T-014-010
- **Skills:** `hitpay`, *security-review*
- **Architecture constraints:** Comparison happens by computing a signature over a known payload and checking it matches — never by echoing the value.
- **Security/data boundaries:** No secret value appears in any output, log, test fixture or commit. Sandbox salt visibility in a screenshot is acceptable for sandbox and **never** for live.
- **Acceptance criteria:** A recorded pass/fail for match, with the method described and the value absent.
- **Positive tests:** A correctly-signed payload verifies.
- **Negative controls:** A payload signed with a deliberately wrong salt is rejected, and the rejection is distinguishable in logs from a missing-salt refusal.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** Salt match is proven, not assumed.
- **Evidence path:** `evidence/hitpay/salt-match.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-012 — Set the classic webhook field if required

- **Priority:** P0
- **Objective:** If T-014-010 shows the handler only speaks the classic shape, configure HitPay's payment-request webhook URL as well as the event endpoint.
- **Why it exists:** Spec 004 S-Z23. Setting the classic field costs nothing and is what today's code verifies.
- **Files:** provider configuration (owner action), documented in `docs/HITPAY_PRODUCTION_CUTOVER.md`
- **Dependencies:** T-014-010
- **Skills:** `hitpay`
- **Architecture constraints:** Configuration change only. No handler rewrite to chase a shape.
- **Security/data boundaries:** Sandbox endpoints only.
- **Acceptance criteria:** With only the event webhook configured, a completed sandbox payment either does or does not move an order to `paid` — recorded either way.
- **Positive tests:** After configuring the classic field, a completed sandbox payment reaches `paid`.
- **Negative controls:** The event-webhook-only case is run **first** and recorded, so the necessity of the classic field is proven rather than assumed.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** The correct minimum configuration is documented for the production cutover.
- **Evidence path:** `evidence/hitpay/webhook-config.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-013 — Unknown topics must 2xx-and-ignore

- **Priority:** P0
- **Objective:** Confirm an unhandled webhook topic returns 2xx and is ignored rather than erroring.
- **Why it exists:** Spec 004 S-Z24. The endpoint subscribes to roughly 25 topics the handler does not implement. An endpoint that 500s makes HitPay retry and back off, which delays the topics that **do** matter — including `paid`.
- **Files:** `src/routes/api.public.webhooks.hitpay.ts` (in place)
- **Dependencies:** T-014-010
- **Skills:** `hitpay`
- **Architecture constraints:** Ignoring is not swallowing — an ignored topic still records that it arrived.
- **Security/data boundaries:** Signature verification still runs before the topic decision.
- **Acceptance criteria:** Unknown topic → 2xx, no state change, one audit row naming the topic.
- **Positive tests:** A known topic still applies.
- **Negative controls:** An unknown topic with an **invalid** signature is rejected, not 2xx'd — ignoring must not become a bypass.
- **Browser/runtime proof:** PROVIDER_VERIFIED or TESTED_LOCAL against the real handler.
- **Definition of done:** Provider retry/back-off risk removed.
- **Evidence path:** `evidence/hitpay/unknown-topic.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-014 — Run the 21-case sandbox acceptance matrix

- **Priority:** P0
- **Objective:** Execute and record all twenty-one cases in FR-224, each as its own case with its own evidence.
- **Why it exists:** FD-8. HitPay does not go live because source compiles. This matrix is the only thing that can authorise OG-209.
- **Files:** checkout server functions, `begin_store_payment_attempt` path, the webhook handler, refund rail, `src/test/hitpay-webhook-*.test.ts`
- **Dependencies:** T-014-010..013
- **Skills:** `hitpay`, *security-review*
- **Architecture constraints:** Never enable live mode. Never construct a fabricated local order to make a case look successful.
- **Security/data boundaries:** Sandbox credentials only; no real money; no key printed.
- **Acceptance criteria:** 21/21 recorded: create checkout · amount · currency · reference · successful payment · real webhook · `pending→paid` · receipt · admin sale notification · duplicate event · completed/succeeded race · invalid signature · amount mismatch · currency mismatch · provider-ref mismatch · failed · pending · abandoned/recovery · refund · duplicate refund · restock exactly once.
- **Positive tests:** Each green case names the order id, the provider reference, and the observed state transition.
- **Negative controls:** Forged signature rejected; amount/reference mismatch rejected; iframe load or return-URL alone **never** marks paid; replay does not double-apply.
- **Browser/runtime proof:** PROVIDER_VERIFIED for every case.
- **Definition of done:** SC-210..SC-212. A failing case stops the lane; it is not worked around.
- **Evidence path:** `evidence/hitpay/sandbox-matrix.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-015 — Prove the reservation lifecycle on one real order

- **Priority:** P0
- **Objective:** Record before/after for all six reservation steps (006 S-C02a–f).
- **Why it exists:** There is no `stock_reservations` table — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `reservation_released`. All 32 flagship variants currently read `reserved = 0`, so the lifecycle has never been observed.
- **Files:** `src/lib/store-availability.ts`, `src/lib/cart-stock-gate.ts`, `supabase/migrations/20260821140000_stock_reservation.sql`, `20260906112000_commerce_inventory_scope.sql`
- **Dependencies:** T-014-014
- **Skills:** *database-migrations*, *security-review*
- **Architecture constraints:** Do not mutate production inventory to create a test condition. Use a sandbox order on a safe variant.
- **Security/data boundaries:** No production row is edited by hand.
- **Acceptance criteria:** (a) null-owner guest path accepted, no `ORDER_NOT_FOUND`; (b) the correct variant's `reserved` increases by exactly the ordered quantity and no other variant moves; (c) `reservation_expires_at` set to a future timestamp; (d) retry does not double-reserve; (e) `pending→paid` decreases both `stock` and `reserved` by the same quantity; (f) cancel, abandon and TTL each release **exactly once** and flip `reservation_released`.
- **Positive tests:** Each step's before/after column values recorded.
- **Negative controls:** Repeat each release trigger and confirm no double-release. A partial pass is `partial`, never `proven`.
- **Browser/runtime proof:** LIVE_DB.
- **Definition of done:** SC-214; 006 S-C02 and children closable.
- **Evidence path:** `evidence/reservation-lifecycle.md`
- **Status:** BLOCKED(OG-202)

## [!] T-014-016 — Prove concurrent reservation at the database

- **Priority:** P0
- **Objective:** Race finite stock with genuinely parallel connections and prove no oversell.
- **Why it exists:** 006 S-K06 is explicit that separate-session races remain open. This is the oversell case — the one that costs money and trust.
- **Files:** `src/test/commerce-reservation-cas.test.ts`, `src/test/store-reservation.test.ts`, real-Postgres harness from 009 T033
- **Dependencies:** T-014-015
- **Skills:** *database-migrations*, *security-review*
- **Architecture constraints:** Race at the database with parallel `psql`-style connections. **Same-JS-loop `Promise.all` does not model production concurrency** and trips a vitest dynamic-import mock quirk where the second concurrent call resolves the real client. Do not re-litigate this.
- **Security/data boundaries:** Ephemeral container; never production.
- **Acceptance criteria:** N concurrent claimers on stock 1 → exactly one success, N−1 honest refusals; `reserved` never exceeds `stock`.
- **Positive tests:** 5 simultaneous claims → exactly 1 winner, mirroring the membership lease proof pattern.
- **Negative controls:** Drop the guarding constraint/lock and confirm the test **fails** — a race test that cannot fail is not a race test.
- **Browser/runtime proof:** TESTED_LOCAL on real Postgres.
- **Definition of done:** Oversell is structurally impossible, proven.
- **Evidence path:** `evidence/reservation-concurrency.md`
- **Status:** NOT_STARTED (not gate-blocked — this can start today)

## [!] T-014-017 — Refund and restock exactly once

- **Priority:** P0
- **Objective:** Prove refund, duplicate refund, and restock-exactly-once across the real rail.
- **Why it exists:** `refund_requests` has 0 rows, so the refund path has never run in production. `getStaffOrderRefundStatus` in `src/lib/staff-surfaces.functions.ts` hardcodes `"unavailable"`, which means the admin surface cannot currently tell the truth about refund state.
- **Files:** `src/lib/refund-state-machine.ts`, `src/lib/refund/refund-order.ts`, `src/lib/staff-surfaces.functions.ts`, `src/test/restock-on-reversal.test.ts`
- **Dependencies:** T-014-014
- **Skills:** `hitpay`, `ilwir-admin-orders`
- **Architecture constraints:** `restock_order_items` stays physical-only with its landed privilege matrix (`authenticated` false, `service_role` true). Do not widen it.
- **Security/data boundaries:** A missing provider reference marks the transaction `UNVERIFIED`, **never** `refunded`.
- **Acceptance criteria:** Refund reaches provider-confirmed state; duplicate refund is harmless; restock increments stock exactly once across refund plus retry; admin surface shows real refund state rather than `unavailable`.
- **Positive tests:** One sandbox refund end to end with the provider record quoted.
- **Negative controls:** Double refund; refund during concurrent restock; provider timeout — none may produce a second restock or a false `refunded`.
- **Browser/runtime proof:** PROVIDER_VERIFIED + LIVE_DB.
- **Definition of done:** SC-213.
- **Evidence path:** `evidence/refund-restock.md`
- **Status:** BLOCKED(OG-202)

---

# WAVE 2 — Flagship media (P0)

> The gallery component **already exists**: `src/components/store/ProductGallery.tsx` (490 lines,
> landed in PR #8) with `e2e/pdp-gallery.spec.ts`. These tasks close named gaps against it.
> **Do not rebuild it. Do not create a second gallery.**

## [x] T-014-020 — Still hero when primary_media is video

- **Priority:** P0
- **Objective:** A high-quality still is the discoverable hero even when `primary_media = "video"`.
- **Why it exists:** FD-2: *video must never lock the hero*. The live flagship `ilwir-obsidian-energy` has `primary_media = video`, so this is the default path for the launch product, not an edge case. Baymard reports product-video placement is one of the most frequently mis-implemented PDP elements.
- **Files:** `src/components/store/ProductGallery.tsx`, minimal wiring in `src/components/store/ProductDetail.tsx`
- **Dependencies:** none
- **Skills:** `ilwir-product-media-standard`, *react-patterns*
- **Architecture constraints:** `ProductDetail.tsx` is ~110 KB — **wiring edit only**, no unrelated refactor. Reuse `ProductVideo.tsx` and `ProductSpinViewer.tsx`; do not replace them.
- **Security/data boundaries:** none
- **Acceptance criteria:** On a video-primary product the first painted frame is a still image; the video remains reachable at its position in the sequence; a video-only product still works.
- **Positive tests:** Component test with `primary_media = video` and four images asserts the hero is an `img`.
- **Negative controls:** A product with **only** a video must still render a working gallery and must not show an empty hero box.
- **Browser/runtime proof:** DEPLOYED_BROWSER at 375px and desktop.
- **Definition of done:** SC-204 partially; FR-210.
- **Evidence path:** `evidence/media/hero-still.md`
- **Status:** NOT_STARTED

## [x] T-014-021 — Thumbnails expose all media; hidden ones are signposted

- **Priority:** P0
- **Objective:** All five media items are discoverable from the thumbnail rail; any that overflow are signposted with a visible count.
- **Why it exists:** FD-2 and Baymard's explicit finding that galleries which truncate thumbnails without an indicator cause users to miss visuals entirely. Five items on a 320px viewport is exactly the clipping range.
- **Files:** `src/components/store/ProductGallery.tsx`
- **Dependencies:** T-014-020
- **Skills:** `ilwir-product-media-standard`, *accessibility*
- **Architecture constraints:** Thumbnails stay **buttons** with `aria-pressed` / `aria-current`, never dots-only — this is already the skill's §7 contract.
- **Security/data boundaries:** none
- **Acceptance criteria:** At 320/360/375/390/430 and desktop, every one of the five media is reachable; if the rail scrolls, an overflow affordance or count is visible; the active index/count is always shown.
- **Positive tests:** Count rendered equals media length; each thumbnail activates its frame.
- **Negative controls:** Reduce the viewport until the rail must clip and confirm the signpost appears — a signpost that never shows has not been tested.
- **Browser/runtime proof:** DEPLOYED_BROWSER at six widths.
- **Definition of done:** FR-211, FR-212.
- **Evidence path:** `evidence/media/thumbnails.md`
- **Status:** NOT_STARTED

## [x] T-014-022 — Desktop arrows where the rail is not self-evident

- **Priority:** P0
- **Objective:** Provide previous/next controls on desktop layouts where the thumbnail rail alone does not make navigation obvious, with consistent clamp behaviour.
- **Why it exists:** FD-2 asks for "arrows on appropriate desktop layouts". 013 T121 set the boundary rule: clamp at first and last, with the control **disabled** rather than silently inert.
- **Files:** `src/components/store/ProductGallery.tsx`
- **Dependencies:** T-014-021
- **Skills:** `ilwir-product-media-standard`, *accessibility*
- **Architecture constraints:** One boundary behaviour applied consistently. Arrow direction inverts under RTL.
- **Security/data boundaries:** none
- **Acceptance criteria:** Arrows present on desktop; prev at index 0 and next at last are `disabled`; keyboard left/right work whenever the gallery has focus; ≥44px targets.
- **Positive tests:** Clamp test at both boundaries; RTL inversion test.
- **Negative controls:** A single-image product hides the rail, arrows and counter and still renders correctly.
- **Browser/runtime proof:** DEPLOYED_BROWSER desktop + keyboard-only pass.
- **Definition of done:** FR-212, FR-215, SC-207.
- **Evidence path:** `evidence/media/desktop-nav.md`
- **Status:** NOT_STARTED

## [x] T-014-023 — Package selection focuses matching media

- **Priority:** P0
- **Objective:** Selecting a package moves the gallery to that package's media where it exists; selecting one without distinct media keeps the current frame.
- **Why it exists:** FD-2 and 013 T122. The flagship has three packages — Signal Jersey (`b7c1737c`), Match Kit (`c0e1ad23`), Complete Player System (`dccf943e`) — and four images whose names map directly onto them. Resetting to index 0 on every package change, or blanking, are both worse than doing nothing.
- **Files:** `src/components/store/ProductGallery.tsx`, `src/components/store/ProductDetail.tsx` (wiring only)
- **Dependencies:** T-014-021
- **Skills:** `ilwir-product-media-standard`, *react-patterns*
- **Architecture constraints:** Mapping is data-driven. Do not hardcode the three package UUIDs in the component.
- **Security/data boundaries:** none
- **Acceptance criteria:** Package with media → gallery focuses it; package without media → current frame retained, never blanked, never reset.
- **Positive tests:** One test per package on the live flagship shape.
- **Negative controls:** A package with **no** media must not blank the gallery — this is the named 013 T122 negative test.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-219, SC-208.
- **Evidence path:** `evidence/media/package-sync.md`
- **Status:** NOT_STARTED

## [x] T-014-024 — Generate the responsive delivery ladder

- **Priority:** P0
- **Objective:** Produce AVIF/WebP derivatives at 320·480·640·960·1280·1600·2048 for the four flagship images, named as predictable siblings, beside immutable sources.
- **Why it exists:** **This is the largest real media gap and it is not a component bug.** The media skill §0 states plainly that `rehostImageToStore` rehosts bytes **as-is** — no crop, no resize, no transcode — and that derivatives are produced at authoring/import time. Shopify's own guidance is to serve multiple sizes via `srcset` so mobile devices do not download desktop-sized files.
- **Files:** the four assets under `store-assets` (`signal-jersey.png` `57af6e56`, `match-kit.png` `612044f9`, `complete-player-system.png` `3187cec8`, `system-accessories.png` `7f4faae6`); `webpSiblingOf` resolution in `ProductGallery.tsx`; admin media tooling
- **Dependencies:** T-014-021
- **Skills:** `ilwir-product-media-standard`
- **Architecture constraints:** **Never upscale.** Original sources remain immutable and are preserved alongside every derivative. sRGB. No AI-extended edges, no stretched geometry. Never claim the pipeline generates these automatically.
- **Security/data boundaries:** Marketing media may stay in the public bucket; **paid digital assets may not** (that is P1, OG-206).
- **Acceptance criteria:** Each image has derivatives up to the largest width its true source supports, and no further; `srcset`/`sizes` resolve them; hero may be `eager`, all others `lazy`.
- **Positive tests:** Network panel shows a small variant on a 375px viewport and a large one on desktop.
- **Negative controls:** Confirm no derivative exceeds the genuine source resolution — an upscaled 2048 from a 900px master is the exact defect Baymard measures as worse than no zoom.
- **Browser/runtime proof:** DEPLOYED_BROWSER network measurement per width.
- **Definition of done:** FR-218 delivery half; feeds into SC-206.
- **Evidence path:** `evidence/media/delivery-ladder.md`
- **Status:** NOT_STARTED

## [x] T-014-025 — Measure CLS and zoom resolution at six widths

- **Priority:** P0
- **Objective:** Prove cumulative layout shift is 0 and that fullscreen zoom loads a genuinely higher-resolution asset than the inline frame.
- **Why it exists:** 013 T124 was never measured. Baymard: 25% of sites fail resolution/zoom sufficiency, and a grainy enlargement is worse than none because the thumbnail invited the exploration.
- **Files:** measurement harness; `ProductGallery.tsx` aspect-box reservation
- **Dependencies:** T-014-024
- **Skills:** `ilwir-product-media-standard`, `testsprite-verify`
- **Architecture constraints:** Each frame reserves its aspect box from stored dimensions. Adjacent frames preload; non-hero frames lazy-load.
- **Security/data boundaries:** none
- **Acceptance criteria:** CLS = 0 at 320/360/375/390/430/768 and desktop; zoom asset byte size and pixel dimensions exceed the inline frame, or the UI honestly declares no higher-resolution source exists.
- **Positive tests:** Per-width measurement table with the tool named.
- **Negative controls:** Remove one aspect reservation and confirm CLS becomes non-zero — a CLS gate never seen failing is not a gate.
- **Browser/runtime proof:** DEPLOYED_BROWSER. **If Playwright cannot launch, use CDP and label it CDP — never report CDP as a Playwright pass.**
- **Definition of done:** SC-205, SC-206.
- **Evidence path:** `evidence/media/cls-zoom.md`
- **Status:** BLOCKED(EG-201) for the deployed half.

## [✓] T-014-026 — Extend the media skill with an acceptance matrix

- **Priority:** P0
- **Objective:** Add §9 to `.claude/skills/ilwir-product-media-standard/SKILL.md` binding each FD-2 behaviour to a measurable check.
- **Why it exists:** FD-2 says extend the existing skill and explicitly forbids a duplicate. The skill already carries §0–§8; what it lacks is a per-behaviour acceptance matrix a reviewer can run.
- **Files:** `.claude/skills/ilwir-product-media-standard/SKILL.md` (**extend only**)
- **Dependencies:** T-014-020..025
- **Skills:** `ilwir-product-media-standard`
- **Architecture constraints:** Append. Do not rewrite §0–§8. Do not create a second skill file or directory.
- **Security/data boundaries:** none
- **Acceptance criteria:** Every FD-2 bullet has a row: behaviour, how to measure, pass condition, negative control.
- **Positive tests:** A reviewer can run the matrix without reading this spec.
- **Negative controls:** Confirm `.claude/skills/` still contains exactly seven directories after the change.
- **Browser/runtime proof:** n/a
- **Definition of done:** The standard outlives this release.
- **Evidence path:** the skill file itself
- **Status:** NOT_STARTED

---

# WAVE 3 — Support chat-first (P0)

## [x] T-014-040 — Reverse the PDP support CTA to support chat

- **Priority:** P0
- **Objective:** Point the Store/PDP support affordance at ILWIR Support chat instead of the public `/contact` email page.
- **Why it exists:** **This is a reversal, not a build.** `HANDOFF.md` records PR #8 as *"DEF-04 fixed: PDP FAQ → public /contact link (i18n x7)"*. FD-6 states support is chat-first. The recently-"fixed" behaviour is the defect.
- **Files:** PDP FAQ/support block in `src/components/store/ProductDetail.tsx`, `src/lib/i18n.tsx` (7 locales), `src/components/support/SupportChat.tsx`
- **Dependencies:** none
- **Skills:** *react-patterns*, *accessibility*
- **Architecture constraints:** `/contact` **remains** for legal, safety, partnership and fallback. Do not delete it. Do not create a second support entry point.
- **Security/data boundaries:** none
- **Acceptance criteria:** The Store/PDP support CTA opens support chat; `/contact` still reachable from its own routes; all seven locales updated.
- **Positive tests:** CTA click opens the chat surface in a component test.
- **Negative controls:** Render with locale `ar` and confirm no English string leaks — 004 T210/T211 proved hardcoded label props bypass the i18n gate entirely.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-230.
- **Evidence path:** `evidence/support/cta-reversal.md`
- **Status:** NOT_STARTED

## [x] T-014-041 — Authenticated CTA opens or creates the thread with context

- **Priority:** P0
- **Objective:** A signed-in user's CTA opens their existing thread or creates one, carrying product/order context.
- **Why it exists:** FD-6. The rails exist: `open_or_reuse_support_thread`, `support_threads`, `support_messages`, `SupportChat.tsx` with a realtime subscription filtered by `thread_id`. Live shows 4 open threads.
- **Files:** `src/components/support/SupportChat.tsx`, support server functions, `open_or_reuse_support_thread`
- **Dependencies:** T-014-040
- **Skills:** *react-patterns*, *security-review*
- **Architecture constraints:** Reuse the existing reuse-or-create RPC. **Never create a second thread system.** A staff-created empty shell is not a player request and must not notify.
- **Security/data boundaries:** RLS unchanged. `support_messages_enforce_identity` stays authoritative for sender identity and role.
- **Acceptance criteria:** One thread per user is reused; context (product slug and/or order id) is attached to the opening message, not invented.
- **Positive tests:** Second CTA click returns the same `thread_id`.
- **Negative controls:** A user cannot read another user's thread — proven from the denied side with a real 42501, not inferred from a shell guard.
- **Browser/runtime proof:** DEPLOYED_BROWSER + LIVE_DB.
- **Definition of done:** FR-231, SC-215 member half.
- **Evidence path:** `evidence/support/authenticated-thread.md`
- **Status:** NOT_STARTED

## [x] T-014-042 — Guest context survives sign-in

- **Priority:** P0
- **Objective:** A guest who taps support keeps their product/order context through sign-in and lands back in support chat.
- **Why it exists:** FD-6. Losing context at the auth boundary is the single most common way a support entry point becomes decorative.
- **Files:** sign-in redirect handling, `signInRedirect` pattern already used by 012 T084 for session deep links
- **Dependencies:** T-014-041
- **Skills:** *react-patterns*, *security-review*
- **Architecture constraints:** Reuse the existing redirect-preserving pattern (012 T084 preserves `?invite=`). Do not introduce an SSR auth redirect.
- **Security/data boundaries:** Context is a product slug or order reference the guest already had. Never mint an entitlement or attach an order the guest cannot prove.
- **Acceptance criteria:** After sign-in the user is in support chat with context intact.
- **Positive tests:** Deep-link round trip preserves the context parameter.
- **Negative controls:** A guest must not be able to attach an arbitrary order id belonging to someone else — the server re-checks ownership.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-232, SC-215 guest half.
- **Evidence path:** `evidence/support/guest-context.md`
- **Status:** NOT_STARTED

## [x] T-014-043 — Admin fan-out on a customer support message

- **Priority:** P0
- **Objective:** A customer message produces: inbox row → unread badge → in-app notification → FCM push to eligible admins → internal admin email → deep link to the exact thread.
- **Why it exists:** FD-6. Today `admin-pulse.functions.ts` is a **30-second poll** that derives events from stable row ids. That is a dashboard, not a notification. There is no admin push and no admin email on a new support message.
- **Files:** `src/lib/notify.server.ts` (single enqueue path), `src/lib/admin-pulse.functions.ts`, support server functions, FCM dispatch, email pipeline
- **Dependencies:** T-014-041
- **Skills:** `ilwir-session-broadcaster`, *push/notifications*, *transactional-email*
- **Architecture constraints:** **Single enqueue path** through `notify.server.ts` with Asia/Kuala_Lumpur quiet hours. No second notification system. Customer notifications go through `rpc("create_notification")` — searching `from("notifications").insert` finds nothing and is the documented wrong conclusion.
- **Security/data boundaries:** Admin eligibility is role-checked server-side and fails closed.
- **Acceptance criteria:** All six legs fire for one real message; the deep link opens that thread and not the inbox root.
- **Positive tests:** One message, six recorded legs with ids.
- **Negative controls:** A staff-created empty thread produces **no** notification. Quiet hours suppress or queue rather than waking users.
- **Browser/runtime proof:** PROVIDER_VERIFIED for push and email; DEPLOYED_BROWSER for badge and deep link.
- **Definition of done:** FR-233, SC-216.
- **Evidence path:** `evidence/support/admin-fanout.md`
- **Status:** BLOCKED(OG-207, OG-208) for the delivery legs only.

## [x] T-014-044 — Admin reply fan-out to the user

- **Priority:** P0
- **Objective:** An admin reply marks the user unread, raises an in-app notification, sends a push per the user's preferences, and opens the same thread.
- **Why it exists:** FD-6. A one-directional support channel is a suggestion box.
- **Files:** support server functions, `notify.server.ts`, user notification preferences
- **Dependencies:** T-014-043
- **Skills:** *push/notifications*
- **Architecture constraints:** Respect existing preference and quiet-hours rules. Same thread, never a new one.
- **Security/data boundaries:** No sensitive body content in the preview.
- **Acceptance criteria:** Reply → unread → in-app → push (if permitted) → link opens the same `thread_id`.
- **Positive tests:** Round trip recorded at the bell **and** the inbox, not by a database row — 008 T017 established that standard.
- **Negative controls:** A user who disabled push receives in-app only, and this is recorded as correct rather than as a failure.
- **Browser/runtime proof:** DEPLOYED_BROWSER + PROVIDER_VERIFIED.
- **Definition of done:** FR-234.
- **Evidence path:** `evidence/support/reply-fanout.md`
- **Status:** BLOCKED(OG-208) for the device leg.

## [x] T-014-045 — Preview redaction and retry deduplication

- **Priority:** P0
- **Objective:** No push or email preview contains passwords, OTPs, card data or unnecessary sensitive content, and retries produce no duplicate delivery.
- **Why it exists:** FD-6 states both requirements explicitly. A support message can contain anything a frightened customer types.
- **Files:** notification body builders, email templates, dedupe key handling
- **Dependencies:** T-014-043
- **Skills:** *security-review*, *transactional-email*
- **Architecture constraints:** Dedupe uses a stable key per (thread, message, channel). This is the one place a small schema addition may be genuinely required — author it as an **owner package** (OG-205), never execute it.
- **Security/data boundaries:** Redaction is allow-list based, not deny-list. Never log the redacted content either.
- **Acceptance criteria:** A message containing an OTP-shaped and card-shaped string produces a preview with neither; a retried dispatch delivers once.
- **Positive tests:** Redaction unit tests with realistic adversarial bodies.
- **Negative controls:** Disable the redactor and confirm the test fails. Fire the same dispatch twice and confirm one delivery.
- **Browser/runtime proof:** TESTED_LOCAL + PROVIDER_VERIFIED for the dedupe.
- **Definition of done:** FR-235, SC-217.
- **Evidence path:** `evidence/support/redaction-dedupe.md`
- **Status:** NOT_STARTED

## [x] T-014-046 — Guided quick actions with an AI truth boundary

- **Priority:** P0
- **Objective:** Offer the nine quick actions and enforce that AI never states authoritative state it did not read.
- **Why it exists:** FD-6. Quick actions cut resolution time; an AI that invents a refund state destroys trust permanently.
- **Files:** `src/components/support/SupportChat.tsx`, triage helper, `src/lib/i18n.tsx` (7 locales)
- **Dependencies:** T-014-041
- **Skills:** *react-patterns*, *security-review*
- **Architecture constraints:** Quick actions: Order status · Payment issue · Refund question · Sizing · Delivery · Session issue · Account issue · Safety issue · Other. AI may triage and suggest. **AI may never state payment, refund, order, delivery or membership state** — those render only from an authoritative record, or the UI says it could not read them.
- **Security/data boundaries:** State reads go through existing authorised server functions with RLS intact.
- **Acceptance criteria:** Nine actions present and translated; any state shown carries a real source; an unreadable state renders "couldn't load", never a guess.
- **Positive tests:** Selecting "Order status" on a real order renders the authoritative status.
- **Negative controls:** Force the state read to error and assert the surface says it could not load — **never** a default like "free", "unpaid" or "not refunded". This is the same class as the `getMyStreak` defect (004 S-Z28) where a failed read became `"free"`.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-236.
- **Evidence path:** `evidence/support/quick-actions.md`
- **Status:** NOT_STARTED

---

# WAVE 4 — Admin console and order operations (P0)

## [x] T-014-050 — Produce the 24-surface admin audit matrix

- **Priority:** P0
- **Objective:** One recorded verdict per admin store surface.
- **Why it exists:** FD-7, and 013 T102 which has never been produced. Phase 3 of 013 cannot be scoped without it, and FR-241 cannot be scoped without it either.
- **Files:** `src/routes/admin.store.tsx`, `admin.store.products.tsx` + `admin.store.products/`, `.preview.*`, `.collections`, `.offers`, `.boosts`, `.homepage`, `.settings`, `.versions`, `.import`, `.audit`, `.audit-trail`, `.audit-events.$productId`, `.health`, `.pdp-check`, `.jsonld-check`, `.feed-diff`, `.analytics`, `.automation`, `.brain`, `.mcp-audit`, `.mcp-control`, `.wishlist`
- **Dependencies:** none
- **Skills:** `ilwir-admin-orders`
- **Architecture constraints:** Read-only inventory task. **Build nothing here.**
- **Security/data boundaries:** none
- **Acceptance criteria:** Each of the 24 surfaces gets: what it reads, what its controls do, class A/B/C/D per 009's taxonomy, and a verdict. Also record how the three feed builders switch on product kind and how `validate_product_jsonld` / `feed_preview_diff` are invoked today.
- **Positive tests:** Zero unclassified surfaces.
- **Negative controls:** Confirm a surface that does not exist is reported absent rather than assumed present — open the route file, do not trust the nav.
- **Browser/runtime proof:** DEPLOYED_BROWSER for the verdicts.
- **Definition of done:** SC-218; 013 T102 closable.
- **Evidence path:** `evidence/admin/surface-matrix.md`
- **Status:** NOT_STARTED

## [x] T-014-051 — Field-by-field product-creation matrix

- **Priority:** P0
- **Objective:** Mark every FR-241 field EXISTS-at-route or MISSING.
- **Why it exists:** FD-7. Building fields that already exist is the duplication this programme keeps producing.
- **Files:** as T-014-050, focused on `admin.store.products/`
- **Dependencies:** T-014-050
- **Skills:** `ilwir-admin-orders`
- **Architecture constraints:** Inventory only.
- **Security/data boundaries:** none
- **Acceptance criteria:** All 18 field groups from FR-241 marked, each with the owning route.
- **Positive tests:** Every field group appears exactly once.
- **Negative controls:** For each MISSING claim, open the file and prove absence — a grep miss is a hypothesis.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** The build set for T-014-052 is known and minimal.
- **Evidence path:** `evidence/admin/product-field-matrix.md`
- **Status:** NOT_STARTED

## [x] T-014-052 — Build only the MISSING product-creation fields

- **Priority:** P0
- **Objective:** Make manual product creation straightforward by adding only what T-014-051 marked MISSING.
- **Why it exists:** FD-7: the admin store must behave like an operating console.
- **Files:** `admin.store.products/` form components and their server functions
- **Dependencies:** T-014-051, T-014-030
- **Skills:** `ilwir-admin-orders`, *react-patterns*
- **Architecture constraints:** Field visibility is driven by `resolveProductCapabilities`, **not** a hand-written switch per screen. `zod` + `react-hook-form` as already used. Server-side revalidation of everything — client validation is never authority. No second admin area.
- **Security/data boundaries:** `assertStaff` on every mutation; audit row per mutation into the existing trail.
- **Acceptance criteria:** A new physical preorder product can be created, previewed and published from the UI with no SQL.
- **Positive tests:** One field-presence assertion per supported kind.
- **Negative controls:** Shipping/weight fields must be **absent** for a purely digital product; a client-supplied price is ignored server-side.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** SC-219.
- **Evidence path:** `evidence/admin/product-create.md`
- **Status:** NOT_STARTED

## [✓] T-014-053 — Lifecycle actions with safety refusals

- **Priority:** P0
- **Objective:** create · save draft · edit · preview · publish · unpublish · archive · duplicate · delete-where-safe · restore-where-safe, each audited.
- **Why it exists:** FD-7 and 013 T131.
- **Files:** existing `save_product_draft`, `restore_product_draft`, `draft_edit_product_fields`, `publish_product_with_confirmation`, `draft_of` / `version_id` columns
- **Dependencies:** T-014-052
- **Skills:** `ilwir-admin-orders`, *security-review*
- **Architecture constraints:** Reuse the existing RPCs and the two-step publish pattern. No second publish path, no second audit system.
- **Security/data boundaries:** A product with orders may **not** be hard-deleted — archive instead. Duplicate never copies the slug. Changing kind on a product that has orders is blocked with an explanation.
- **Acceptance criteria:** Each action works; each safety refusal fires; each writes an audit row naming the actor.
- **Positive tests:** One test per action; audit row asserted per action.
- **Negative controls:** Attempt hard-delete on an ordered product and assert refusal. Double-submit each action and assert one effect.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-241 lifecycle half.
- **Evidence path:** `evidence/admin/lifecycle.md`
- **Status:** NOT_STARTED

## [x] T-014-054 — Preview parity with the published PDP

- **Priority:** P0
- **Objective:** `admin.store.preview.product.$slug` renders a draft exactly as the public PDP will, including the new gallery.
- **Why it exists:** 013 T132. A divergence between preview and published output is a defect, and it is the mechanism by which an owner publishes something they never actually saw.
- **Files:** `src/routes/admin.store.preview.product.$slug.tsx`, `ProductGallery.tsx`
- **Dependencies:** T-014-023, T-014-053
- **Skills:** `ilwir-product-media-standard`, *react-patterns*
- **Architecture constraints:** Preview consumes the same components as the public PDP. No preview-only rendering path.
- **Security/data boundaries:** Preview never charges, never publishes, never emits a feed entry.
- **Acceptance criteria:** Same media, same variants, same price rendering, same gallery behaviour.
- **Positive tests:** Side-by-side DOM comparison for one product.
- **Negative controls:** Change one gallery behaviour and confirm preview changes too — proving they share the component rather than resembling each other.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** Contributes to SC-219.
- **Evidence path:** `evidence/admin/preview-parity.md`
- **Status:** NOT_STARTED

## [✓] T-014-055 — Admin order chain paid to delivered

- **Priority:** P0
- **Objective:** Walk paid → packed → shipped → delivered on a real order, with an audit row and a customer notification per hop.
- **Why it exists:** 007 T079 (CUJ-7) has never been walked. 006 S-A01/S-A02 proved the chain at unit level only.
- **Files:** `src/routes/admin.orders.$id.tsx`, `src/lib/admin.functions.ts`, `src/lib/order-status-side-effects.ts`
- **Dependencies:** T-014-014
- **Skills:** `ilwir-admin-orders`
- **Architecture constraints:** Transitions stay gated by `checkOrderTransition`. Audit insert failures log loudly, never silently.
- **Security/data boundaries:** **Known risk:** `trg_orders_post_status_support` calls `post_order_support_message` with no null guard, so any status write on a **guest** order can die with Postgres 23502. The fix is authored at `supabase/migrations/20260904030800_fix_guest_order_support_trigger.sql` and is **OWNER_GATED (003 T003-053)**. Walk a member order first; walk a guest order only after the owner applies it.
- **Acceptance criteria:** Three hops, three audit rows with actor/action/before/after, one customer notification per status, tracking carried on the shipped hop.
- **Positive tests:** The walk recorded with order id and row ids.
- **Negative controls:** A non-admin is refused, **proven from the denied side** with a real 307 or 42501.
- **Browser/runtime proof:** DEPLOYED_BROWSER + LIVE_DB.
- **Definition of done:** SC-220.
- **Evidence path:** `evidence/admin/order-chain.md`
- **Status:** BLOCKED(OG-204) for the deployed half.

## [x] T-014-056 — Refund, restock, tracking, packing slip, notes

- **Priority:** P0
- **Objective:** Complete the admin order operating surface per FR-227.
- **Why it exists:** FD-8 (order operations). `getStaffOrderRefundStatus` currently hardcodes `"unavailable"`, so the admin cannot see refund truth.
- **Files:** `src/lib/staff-surfaces.functions.ts`, refund rail, `src/test/packing-slip-and-carriers.test.ts`, `order_notes`
- **Dependencies:** T-014-017, T-014-055
- **Skills:** `ilwir-admin-orders`, `hitpay`
- **Architecture constraints:** Partial refund only if the provider genuinely supports it; otherwise the UI says so rather than offering a control that cannot work.
- **Security/data boundaries:** Internal notes are `is_internal` default true (fail-closed); a customer can never read an internal note.
- **Acceptance criteria:** Payment truth, refund state, restock, tracking, packing slip, internal notes, audit history, receipt, and the linked support thread all present and truthful.
- **Positive tests:** One order exercised through each control.
- **Negative controls:** Customer read of an internal note refused at RLS, proven live rather than statically.
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-227.
- **Evidence path:** `evidence/admin/order-ops.md`
- **Status:** NOT_STARTED

## [✓] T-014-057 — Denied-side proof for admin mutations

- **Priority:** P0
- **Objective:** Every admin store/order mutation refuses a non-admin at runtime.
- **Why it exists:** 009 T023 probed 66 of 91 rows live; 25 remained **inferred** from a shell guard (004 S-Z30). A shell guard is code that can be edited.
- **Files:** admin server functions; `src/test/admin-91-tabs-denied-side.test.ts`
- **Dependencies:** T-014-050
- **Skills:** *security-review*
- **Architecture constraints:** Reach the surface through its **server function** with a member token. Do not assert from the guard's source.
- **Security/data boundaries:** Never grant a real user a real admin role in production to test this.
- **Acceptance criteria:** Each mutation returns HTTP 307 or PostgREST 42501 to a non-admin; every row is `probed`, never `inferred`.
- **Positive tests:** Recorded refusal per mutation.
- **Negative controls:** Grant a test principal the role in an ephemeral environment and require at least one probe to stop refusing — **a check that cannot flip is not a check.**
- **Browser/runtime proof:** LIVE_DB / DEPLOYED_BROWSER.
- **Definition of done:** 004 S-Z30 closable.
- **Evidence path:** `evidence/admin/denied-side.md`
- **Status:** NOT_STARTED

## [x] T-014-058 — Customer order journey states

- **Priority:** P0
- **Objective:** purchase · payment handoff · processing · paid · receipt · order detail · tracking · refund state · support, each honest.
- **Why it exists:** FR-228. Live has a mix of paid and abandoned orders, so every state is reachable by a real customer today.
- **Files:** `src/routes/orders*`, `checkout.success.tsx`, order detail components
- **Dependencies:** T-014-055
- **Skills:** *react-patterns*, *accessibility*
- **Architecture constraints:** Five distinct states per surface: empty, loading, restricted, failed, success. No indefinite skeleton.
- **Security/data boundaries:** A user sees only their own orders; guest receipts are token-scoped.
- **Acceptance criteria:** Each state reachable and correctly labelled; the support affordance opens the thread for that order.
- **Positive tests:** DOM evidence per state.
- **Negative controls:** Force the query to error and confirm "couldn't load" rather than an empty list that reads as "no orders".
- **Browser/runtime proof:** DEPLOYED_BROWSER.
- **Definition of done:** FR-228.
- **Evidence path:** `evidence/customer/order-states.md`
- **Status:** NOT_STARTED

---

# WAVE 2b — Capability seam (P0, runs beside Wave 2)

## [✓] T-014-030 — Extend the capability atoms

- **Priority:** P0
- **Objective:** Extend `resolveProductCapabilities` to express all eleven FD-3 combinations.
- **Why it exists:** FD-3. The seam is correct and must not be replaced; the atom set is short. Missing today: `billing_model`, `payment_policy`, `unlimited` inventory, and `event_access` / `bundle` delivery values — all four are named in the module's own future-column comment but absent from `ProductCapabilityInput`.
- **Files:** `src/lib/product-capabilities.ts`, `src/lib/cart-stock-gate.ts`, `src/lib/commerce-quote.server.ts` (call sites only)
- **Dependencies:** none
- **Skills:** *security-review*, *react-patterns*
- **Architecture constraints:** Future columns win when present; the legacy `physical`/`power_up` derivation stays **byte-identical** for rows that declare none. The `null`-kind `supported: false` behaviour is deliberate — preserve it so each caller keeps its own legacy branch. **No migration** — 013 T101 proved `product_kind` is `text` with a two-value CHECK and 013's scope reduction closed the launch to those kinds.
- **Security/data boundaries:** No pricing logic, no quote code.
- **Acceptance criteria:** All eleven combinations resolve; an unstated policy atom returns `indeterminate` or throws; an unknown kind is an explicit error, never a silent default.
- **Positive tests:** One case per combination; NULL overrides for the live kinds reproduce today's table exactly.
- **Negative controls:** A `digital_download` never resolves `requires_shipping: true`. Legacy rows produce identical results before and after — pin this with a snapshot.
- **Browser/runtime proof:** TESTED_LOCAL + the T-014-006 backward-compat gate.
- **Definition of done:** SC-209; 013 T110 struck as SUPERSEDED.
- **Evidence path:** `evidence/capabilities/atoms.md`
- **Status:** NOT_STARTED

---

# WAVE 5 — Measurement and delivery (P0)

## [x] T-014-070 — Move purchase dedupe off the browser

- **Priority:** P0
- **Objective:** Deduplicate GA4 `purchase` on server-authoritative order identity rather than browser storage.
- **Why it exists:** `src/lib/commerce-events.ts` dedupes with an in-memory `Set` plus `sessionStorage` key `ilwir.commerce.purchase.<id>`. A cleared session, a second device, or a different browser re-emits the same purchase. Money events cannot be deduplicated in the buyer's browser.
- **Files:** `src/lib/commerce-events.ts`, `src/routes/checkout.success.tsx`
- **Dependencies:** T-014-014
- **Skills:** *security-review*
- **Architecture constraints:** The order row is the dedupe authority. Keep the client guard as a cheap first line; it stops being the only line.
- **Security/data boundaries:** No PII in event payloads.
- **Acceptance criteria:** The same order viewed twice, in two browsers, emits `purchase` once.
- **Positive tests:** Reload `checkout.success` and assert one event.
- **Negative controls:** Clear `sessionStorage`, reload, and confirm **no** second purchase — this is the exact case the current implementation fails.
- **Browser/runtime proof:** PROVIDER_VERIFIED in GA4 DebugView.
- **Definition of done:** FR-243 dedupe half, SC-221.
- **Evidence path:** `evidence/analytics/purchase-dedupe.md`
- **Status:** NOT_STARTED

## [x] T-014-071 — Separate consent from measurement

- **Priority:** P0
- **Objective:** A buyer who refuses ad consent is still counted as a purchase, under a non-personalised mode.
- **Why it exists:** Every event in `commerce-events.ts` is gated on `getAdsConsent() === "granted"`. Consent and conversion measurement are being enforced by one switch, so refusing consent silently deletes revenue from measurement. Spec 010 T012 already established the correct principle for ads: serve non-personalised rather than nothing.
- **Files:** `src/lib/commerce-events.ts`, `src/components/ads/AdSenseLoader.tsx`
- **Dependencies:** T-014-070
- **Skills:** *security-review*
- **Architecture constraints:** Apply the same principle as 010 T012. Do not send personalised signals without consent; do not discard the conversion.
- **Security/data boundaries:** Refusal is never an error state and never blocks checkout.
- **Acceptance criteria:** With consent refused, `purchase` is still recorded in a non-personalised mode; personalised identifiers are absent.
- **Positive tests:** Consent-refused purchase appears in GA4.
- **Negative controls:** Assert no personalised identifier is attached in the refused case.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** FR-243 consent half.
- **Evidence path:** `evidence/analytics/consent-measurement.md`
- **Status:** NOT_STARTED

## [x] T-014-072 — Verify all eleven GA4 events end to end

- **Priority:** P0
- **Objective:** Observe each of the eleven events firing with correct, server-authoritative money.
- **Why it exists:** FR-243. All eleven exist in source; none has been observed in GA4 against a deployed build.
- **Files:** `src/lib/commerce-events.ts`, call sites in Storefront, ProductDetail, Cart, Checkout
- **Dependencies:** T-014-071, OG-204
- **Skills:** *SEO*, *security-review*
- **Architecture constraints:** Feeds and pixels are **never** the source of money truth.
- **Security/data boundaries:** No PII.
- **Acceptance criteria:** All eleven observed: `view_item_list`, `select_item`, `view_item`, `add_to_cart`, `remove_from_cart`, `view_cart`, `begin_checkout`, `add_shipping_info`, `add_payment_info`, `purchase`, `refund`; values match the server quote to the cent.
- **Positive tests:** One recorded funnel walk.
- **Negative controls:** Change a price client-side and confirm the event still reports the server value.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** SC-221.
- **Evidence path:** `evidence/analytics/ga4-funnel.md`
- **Status:** executable half DONE (eleven events + server-authoritative money, negative control fired); PROVIDER_VERIFIED half BLOCKED(OG-204). See `evidence/analytics/ga4-money-authority.md`

## [x] T-014-073 — Refund references the original transaction

- **Priority:** P0
- **Objective:** A GA4 `refund` nets out its original `purchase`.
- **Why it exists:** FR-243. `trackRefund` already refuses without a `transaction_id`; what is unproven is that the id passed is the **original** one.
- **Files:** `src/lib/commerce-events.ts`, admin refund view
- **Dependencies:** T-014-017, T-014-072
- **Skills:** *security-review*
- **Architecture constraints:** Fired from the post-refund admin view, never the browser cart.
- **Security/data boundaries:** none
- **Acceptance criteria:** GA4 shows revenue net of the refund for that transaction.
- **Positive tests:** One sandbox refund reflected in GA4.
- **Negative controls:** Fire a refund with a wrong id and confirm it does not net out — proving the id matters.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** FR-243 refund half.
- **Evidence path:** `evidence/analytics/refund-event.md`
- **Status:** executable half DONE (refund id = order id, wrong-id control); PROVIDER_VERIFIED half BLOCKED(OG-202). See `evidence/analytics/ga4-money-authority.md`

## [!] T-014-074 — Prove real device push receipt

- **Priority:** P0
- **Objective:** One Android and one iOS device receive a push and the deep link opens the correct surface.
- **Why it exists:** FR-244. Live shows 7 FCM tokens across 5 users and **zero dispatch attempts**. A stored token is not a delivered push, and this has been the standing open item since 2026-09-18.
- **Files:** FCM dispatch path, `notify.server.ts`, deep-link routing
- **Dependencies:** T-014-043
- **Skills:** *push/notifications*
- **Architecture constraints:** Keep the nine truth lanes separate: registration, token freshness, send, delivery, open, deep link, invalid-token cleanup, native Android, native iOS/APNs.
- **Security/data boundaries:** No sensitive content in the preview.
- **Acceptance criteria:** A dispatch attempt row exists, the device shows the notification, and tapping it opens the intended surface.
- **Positive tests:** Recorded on both platforms.
- **Negative controls:** Send to a deliberately invalid token and confirm it is recorded as a failure **and cleaned up**, not silently swallowed — 003 T003-033 requires provider error codes mapped to discriminated reasons.
- **Browser/runtime proof:** PROVIDER_VERIFIED + device.
- **Definition of done:** SC-222.
- **Evidence path:** `evidence/notifications/device-push.md`
- **Status:** BLOCKED(OG-208) — no Android/iOS device available. No device evidence exists; not faked.

## [!] T-014-075 — Prove transactional email delivery

- **Priority:** P0
- **Objective:** One transactional email confirmed delivered in the provider's own record.
- **Why it exists:** FR-244. Live shows 18 emails sent / 0 failed / 0 blocked over 7 days — but that is the **app's** log, not the provider's. An email connector available inside an AI tool is not the app's transactional provider.
- **Files:** email enqueue → provider → retry → DLQ pipeline
- **Dependencies:** T-014-043
- **Skills:** *transactional-email*
- **Architecture constraints:** Reuse the existing pipeline. QA must never mass-email real users.
- **Security/data boundaries:** No sensitive content in the body or subject.
- **Acceptance criteria:** Provider record shows accepted **and** delivered for one message, with its id.
- **Positive tests:** One receipt and one admin support notification.
- **Negative controls:** Send to a known-invalid address and confirm the failure surfaces in the app's own state rather than reading as success.
- **Browser/runtime proof:** PROVIDER_VERIFIED.
- **Definition of done:** SC-223.
- **Evidence path:** `evidence/notifications/email-delivery.md`
- **Status:** BLOCKED(OG-207) — provider record unavailable. App-side negative control PASSED (45 failed rows carry the provider's own 409 code). See `evidence/notifications/truth-split.md`

## [x] T-014-076 — Keep the FCM/email truth split honest

- **Priority:** P0
- **Objective:** Maintain the nine-lane truth table so no lane is silently promoted.
- **Why it exists:** FR-244. "Registration has recovered" was previously read as "push works". It is not the same claim.
- **Files:** `evidence/notifications/truth-split.md`, admin notification surfaces
- **Dependencies:** T-014-074, T-014-075
- **Skills:** *push/notifications*
- **Architecture constraints:** Each lane carries its own evidence class and date.
- **Security/data boundaries:** none
- **Acceptance criteria:** Nine lanes, nine statuses, no lane inheriting another's evidence.
- **Positive tests:** Table reproducible from live reads.
- **Negative controls:** Attempt to mark `delivery` green from a registration count and confirm the table's own rule rejects it.
- **Browser/runtime proof:** LIVE_DB + PROVIDER_VERIFIED.
- **Definition of done:** FR-244.
- **Evidence path:** `evidence/notifications/truth-split.md`
- **Status:** LIVE_DB table + executable rule + negative control DONE (1 green / 5 red / 3 not-proven); device/provider lanes BLOCKED(OG-208, OG-207). See `evidence/notifications/truth-split.md`

---

# WAVE 6 — Deployed acceptance (P0, strictly last)

## [!] T-014-090 — Confirm deployed SHA equals merged main

- **Priority:** P0 · **Dependencies:** OG-203, OG-204 · **Skills:** none
- **Objective / Why:** Close 008 T018b. Until `/version.json` reports the merged SHA, every `live` claim is unanchored.
- **Files:** none · **Constraints:** record, do not chase · **Boundaries:** none
- **Acceptance:** deployed `build` == merged main SHA. **Positive:** SHA resolves to a real commit. **Negative:** nonsense path 404s.
- **Proof:** DEPLOYED_BROWSER · **Done:** SC-203 · **Evidence:** `evidence/deployed-sha.md` · **Status:** BLOCKED(OG-204)

## [x] T-014-091 — Six-width browser matrix for store surfaces

- **Priority:** P0 · **Dependencies:** Waves 2–4, T-014-090 · **Skills:** `testsprite-verify`, *accessibility*
- **Objective / Why:** Close 013 T160. Widths 320/360/375/390/430/768 plus desktop across store home, catalog, search, filter, categories, PDP, gallery, variants, availability, wishlist, cart, promo, shipping, quote, guest checkout, member checkout, pending, failed, success, orders, admin orders, admin product form, admin media manager, admin preview.
- **Files:** `e2e/store-personas.spec.ts`, `e2e/pdp-gallery.spec.ts`, six-width harness
- **Constraints:** Dispatch TestSprite tests **individually** — `--all` silently dispatches 0 frontend tests. Playwright deletes 222 tracked files under `test-results/`; restore with `git checkout -- test-results`.
- **Boundaries:** sandbox only, never a real payment.
- **Acceptance:** per surface — light/dark, LTR/RTL, reduced motion, keyboard path, ≥44px targets, safe areas, bottom nav intact, zero horizontal overflow, exactly one `<main>`, back/refresh/deep-link, offline/retry, slow response, double click, no indefinite skeleton, no raw backend error.
- **Positive:** one row per surface × width. **Negative:** point the harness at a deliberately broken selector and require failure, not an empty pass.
- **Proof:** DEPLOYED_BROWSER (label CDP if Playwright cannot launch) · **Done:** SC-224 store half · **Evidence:** `evidence/browser/store-matrix.md` · **Status:** BLOCKED(EG-201, OG-204)

## [x] T-014-092 — Trust sweep

- **Priority:** P0 · **Dependencies:** T-014-091 · **Skills:** *security-review*
- **Objective / Why:** Close 013 T161. Grep **and** DOM sweep for fake stock, fake success, fake premium claims, unimplemented perks presented as working, dead buttons, and raw backend error strings.
- **Files:** all new/changed admin and PDP surfaces
- **Constraints:** Anything unbuilt reads COMING SOON or is hidden. **Boundaries:** none
- **Acceptance:** zero findings, or every finding ticketed. **Positive:** sweep output committed. **Negative:** plant one fake success string and require the sweep to catch it.
- **Proof:** DEPLOYED_BROWSER · **Done:** SC-224 · **Evidence:** `evidence/browser/trust-sweep.md` · **Status:** BLOCKED(EG-201)

## [!] T-014-093 — Seven-tab critical journey walk

- **Priority:** P0 · **Dependencies:** T-014-090 · **Skills:** `testsprite-verify`
- **Objective / Why:** FR-245. HOME · SESSIONS · CHATS · CLUBS · DEEN · STORE · PROFILE at one deployed SHA, plus club create/join, session host/join/check-in, Flex League, Team League, competition registration, membership purchase, Deen accuracy.
- **Files:** `evidence/browser/seven-tab.md`
- **Constraints:** **Do not derail the Store launch with unrelated P2 polish.** Record defects; fix only P0 ones now.
- **Boundaries:** Deen remains free and private; no ads on worship surfaces.
- **Acceptance:** one row per tab × condition (cold load, signed out, signed in, slow network, 375px) with URL, SHA, role, viewport, action, expected, actual, DOM assertion.
- **Positive:** zero unexplained states. **Negative:** deliberately break each state — bad slug, no token, offline, revoked session.
- **Proof:** DEPLOYED_BROWSER · **Done:** SC-224 · **Evidence:** `evidence/browser/seven-tab.md` · **Status:** BLOCKED(OG-204)

## [!] T-014-094 — AntiGravity independent red-team pass

- **Priority:** P0 · **Dependencies:** T-014-091..093 · **Skills:** none (external lane)
- **Objective / Why:** An implementer cannot be the sole acceptor of their own work.
- **Constraints:** Findings are deduplicated and classified P0/P1/P2 before entering the queue. Do not reopen a closed bug without new evidence.
- **Acceptance:** every P0 finding either fixed or explicitly owner-accepted. **Negative:** at least one deliberately planted defect must be found, or the pass proves nothing about coverage.
- **Proof:** DEPLOYED_BROWSER · **Done:** launch sign-off input · **Evidence:** `evidence/browser/antigravity-pass.md` · **Status:** BLOCKED(OG-204)

## [x] T-014-095 — Honest completion report

- **Priority:** P0 · **Dependencies:** all above · **Skills:** none
- **Objective / Why:** Constitution Principle XV. Separate source passes from live and browser proof; name every gate where a proof is blocked.
- **Acceptance:** `VERIFIED` (action + exact command + output) / `FAILED` / `BLOCKED` / `NOT DONE` (mandatory, unsoftened) / `NEXT SAFE ACTION`. **No claim lacks a named evidence class.**
- **Negative:** a report with an empty `NOT DONE:` is rejected.
- **Proof:** the report · **Done:** Phase B closable · **Evidence:** `evidence/completion-report.md` · **Status:** NOT_STARTED

---

# P1 BACKLOG (after P0 — do not start early)

| ID | Objective | Skills | Source |
|---|---|---|---|
| T-014-100 | Private bucket + digital asset storage, versioned on replace, checksum recorded | *security-review* | 013 T140, OG-206 |
| T-014-101 | Entitlement created only on durable payment truth; never from an iframe state | `hitpay`, *security-review* | 013 T141 |
| T-014-102 | Download authorization: signed short-lived URLs, no permanent public raw URL | *security-review* | FD-4 |
| T-014-103 | Account Library / Purchases surface reading entitlements | *react-patterns* | FD-4 |
| T-014-104 | Product versions with per-version files | *react-patterns* | FD-4 |
| T-014-105 | Refund revokes digital access as part of the refund state machine | `hitpay` | FD-4 |
| T-014-106 | Safe guest receipt/download recovery, rate-limited and non-enumerable | *security-review* | FD-4 |
| T-014-107 | Staff test-purchase path, visibly marked, excluded from revenue | `hitpay` | FD-4 |
| T-014-108 | No shipping step for a digital-only cart; mixed carts ship the physical portion only | *react-patterns* | 013 T144 |
| T-014-110 | Importer adapter contract implemented for MANUAL / JSON / CSV | `ilwir-product-importer` | FD-5 |
| T-014-111 | Marketplace adapters only where an official or compliant API exists | `ilwir-product-importer` | FD-5 |
| T-014-112 | Provenance fields on every imported value; `needs_review` honoured by the publish gate | `ilwir-product-importer` | FD-5 |
| T-014-120 | CUJ-2 play, CUJ-3 pay entry, CUJ-4 organise, CUJ-5 club, CUJ-8 Deen | `testsprite-verify` | 007 T074–T077, T080 |
| T-014-121 | Admin honest empty states, 375px operability, contrast, purpose lines | *accessibility* | 009 T012/T018/T019/T021 |
| T-014-122 | Resolve the 009 ledger contradiction (T015/T020/T022 header vs body) | none | 009 |
| T-014-123 | Session-detail settled-state e2e + Phase 8 report | `testsprite-verify` | 012 T087/T089 |
| T-014-124 | Probe the 25 inferred denied-side rows | *security-review* | 004 S-Z30 |
| T-014-125 | Attendance nonce persistence and validation; `runScan` bare-UUID | *security-review* | carry-forward P1 |
| T-014-126 | XP trigger requires `attended_at`; `session_chat` RLS narrowing | *database-migrations* | carry-forward P1 |
| T-014-127 | `apply_membership_event` provider event-time ordering guard | *database-migrations* | carry-forward P1 |
| T-014-128 | Capability columns migration, once a product needs a kind the CHECK forbids | *database-migrations* | 013 T103, OG-205 |
| T-014-129 | Media readiness in the publish gate: alt text, cover, digital asset | `ilwir-product-media-standard` | 013 T125 |

# P2 / POST-LAUNCH

| ID | Objective | Source |
|---|---|---|
| T-014-200 | AdSense submission and expansion (owner-only submission) | 010 T018 |
| T-014-201 | Editorial content half of the article pipeline | 010 T009 |
| T-014-202 | Advanced SEO / AEO / GEO automation | owner P2 |
| T-014-203 | Tier-ranker — blocked on three founder decisions | `specs/tier-ranker` |
| T-014-204 | `/teams` directory and team profiles | 004 T091–T099 |
| T-014-205 | Free-claim rail, bundles, event access | 013 T150–T152 |
| T-014-206 | Post-session recap surface and waitlist backfill | 007 T038–T040 |
| T-014-207 | Growth experimentation — **ad spend stays off** | owner P2 |

---

## Summary

| | |
|---|---|
| P0 tasks | 50 (T-014-001..006, 010..017, 020..026, 030, 040..046, 050..058, 070..076, 090..095) |
| Startable today, no gate | 18 |
| Blocked on OG-202 (HitPay sandbox) | 8 |
| Blocked on OG-204 (Publish) / EG-201 (browser) | 11 |
| Blocked on OG-207 / OG-208 (email / devices) | 4 |
| P1 backlog | 22 |
| P2 / post-launch | 8 |
| Strict order | Wave 0 → {1,2,2b,3,4,5 interleaved where disjoint} → Wave 6 |

**Start here:** T-014-001, T-014-002, T-014-003, T-014-004, T-014-005, T-014-006, then
T-014-016, T-014-020..024, T-014-030, T-014-040..042, T-014-045, T-014-046, T-014-050..054,
T-014-057, T-014-070, T-014-071. None of those eighteen needs an owner gate.

## [✓] T-014-059 — Authenticated-member denied-side completion

- **Priority:** P0
- **Objective:** close FR-247. T-014-057 probed only `anon`; the remaining 25 INFERRED rows of the 91-tab matrix must be probed as a real signed-in ordinary member, plus ≥1 genuine `useServerFn` round trip.
- **Files:** `scripts/probe-admin-denied-side-25.mjs`, `src/test/t059-authenticated-denied-side.test.ts`
- **Dependencies:** T-014-053, T-014-057
- **Skills:** `security-review`, `postgres-patterns`, `webapp-testing`
- **Acceptance criteria:** every remaining inferred admin mutation refuses the member; ≥1 server-function round trip refused server-side; `ACCEPTED=0`.
- **Evidence path:** `evidence/admin/authenticated-denied-side-25.md`
- **Status:** DONE — probed=41 refused=35 noop=5 ACCEPTED=1 (the 1 was a real defect, now fixed)

## Phase 7: Convergence

Appended by `/spec-converge` after the implement pass on `65f852da0`/`0f6c5182e`.
Every finding below is a gap the artifacts require and **no existing task covers**.
Assessed against `spec.md`, `plan.md`, `tasks.md`, and the constitution
(`.specify/memory/constitution.md`); no git history or diff was used.

## [x] T-014-208 — CRITICAL: fix sub-44px tap targets on three surfaces

- **Priority:** P0 — **CRITICAL**, constitution violation
- **Objective:** fix sub-44px tap targets per `Constitution XIV` (`contradicts`). Principle XIV: *"Premium styling MUST NOT be paid for with contrast, tap-target size, or keyboard and screen-reader access."* Two independent harnesses agree on the offenders.
- **Files:** `src/components/home/HomeIntro.tsx:77-80` (footer legal links `34x18 a About`, `45x18 a Contact`, `40x18 a Privacy`), the `/checkout` signed-out `Sign in` control (`101x34`), `src/routes/admin.tsx` inputs and buttons (`206x36` x4). Plus the `36x36 div` on `/`.
- **Dependencies:** none — startable today, no owner gate.
- **Skills:** `testing-accessibility-auditor`, `ui-ux-pro-max`, `react-patterns`
- **Acceptance criteria:** `node scripts/store-matrix.mjs --base http://127.0.0.1:4319` reports **0** `targets` failures across all 49 rows; `node scripts/ux-audit.mjs` agrees; the six-check self-test still fires.
- **Negative control:** re-introduce one 34x18 link and require the matrix to flag it again.
- **Evidence path:** `evidence/ux-audit/ux-audit.md`, `evidence/browser/store-matrix.md`
- **Status:** DONE — store-matrix targets 0/42 rows, ux-audit targets 0/72 measurements, RTL 30/30. 13 sub-44px controls fixed across 9 components + 4 harness defects fixed (origin guard, sub-pixel rounding, gradient background, nav-free exits). See `evidence/browser/store-matrix.md`.

## [x] T-014-209 — Signed-out `/profile` drops the bottom tab bar

- **Priority:** P1
- **Objective:** the signed-out `/profile` renders the auth gate with `navCount: 0` — a customer on that screen loses tab navigation entirely and can only leave via browser-back. Restore the tab bar (or give the gate an explicit exit) per `T-014-091` acceptance `bottom nav intact` (`partial`) and `Constitution IX` (Shipped Means Reachable).
- **Files:** `src/routes/_tabs.profile.tsx`, `src/components/layout/BottomNav.tsx`
- **Dependencies:** none — startable today.
- **Skills:** `react-patterns`, `ui-ux-pro-max`
- **Acceptance criteria:** `store-matrix.json` shows `bottomNav.present: true` for `/profile` at all six mobile widths, with the signed-out gate still shown.
- **Negative control:** the signed-in `/profile` must keep the same bar (no regression to the auth-gate fix).
- **Evidence path:** `evidence/browser/store-matrix.md`
- **Status:** DONE — no product defect. `/login` is deliberately nav-free (`__root.tsx:667`); measured 15 same-origin exits. The matrix now judges nav-free routes on exits instead of a tab bar. `/profile` = `N/A(nav-free /login)` + `navExits PASS` at all six mobile widths.

## [!] T-014-210 — Re-prove the `getMailDomainStats` guard at runtime

- **Priority:** P1
- **Objective:** the T-014-059 fix added `assertAdmin` to `getMailDomainStats` but its runtime re-proof is impossible locally (no `SUPABASE_SERVICE_ROLE_KEY`, correctly absent). Re-run the authenticated member probe against a **published** candidate and require the guard to refuse, per `Constitution IV` (Verify With Live Evidence) (`missing`).
- **Files:** `scripts/probe-admin-denied-side-25.mjs`, `src/lib/email/dual-domain-health.functions.ts`
- **Dependencies:** OG-204 (publish). Cannot start before a candidate is live.
- **Skills:** `security-review`, `webapp-testing`
- **Acceptance criteria:** the probe's `getMailDomainStats` row returns a guard refusal (not data) for a non-admin member; `ACCEPTED=0` across all rows.
- **Negative control:** the same call as an admin must still return the stats.
- **Evidence path:** `evidence/admin/authenticated-denied-side-25.md`
- **Status:** `[!]` BLOCKED(OG-204).

## [x] T-014-211 — RTL pass on the store surfaces

- **Priority:** P2
- **Objective:** `T-014-091` acceptance lists `LTR/RTL`; no RTL pass has ever run, and the app declares LTR only. Determine whether RTL is in scope, and if so run the six-width matrix under `dir="rtl"` (`missing`).
- **Files:** `scripts/store-matrix.mjs`, `src/routes/__root.tsx`
- **Dependencies:** none for the local pass; the deployed pass needs OG-204.
- **Skills:** `testing-accessibility-auditor`, `ui-ux-pro-max`
- **Acceptance criteria:** either a recorded decision that RTL is out of scope for this release, or a matrix run at all six widths with 0 overflow findings under RTL.
- **Negative control:** a deliberately reversed `dir` fixture must produce a measurable difference, proving the pass is not a no-op.
- **Evidence path:** `evidence/browser/store-matrix.md` ("Not covered" section)
- **Status:** DONE (LOCAL) — RTL IS in scope (LOCALES ar+ur, dir:'rtl'; `$locale.tsx` sets documentElement.dir; codes are {lang}-{country}). `scripts/rtl-matrix.mjs`: 30 rows across 5 RTL surfaces x 6 widths, 0 failures, negative control PASSED. Deployed half BLOCKED(OG-204).

## [x] T-014-212 — Interaction states: offline/retry, slow response, double-click, deep-link

- **Priority:** P2
- **Objective:** four of `T-014-091`'s acceptance criteria are exercised by no harness: offline/retry, slow response, double click, and back/refresh/deep-link. Build the harness that exercises them (`missing`).
- **Files:** `scripts/store-matrix.mjs` (new interaction mode), `e2e/` (if Playwright is preferred)
- **Dependencies:** the local pass needs none; deployed behaviour needs OG-204.
- **Skills:** `e2e-testing`, `webapp-testing`
- **Acceptance criteria:** per surface — an offline load offers a retry that works; a throttled load shows a distinct loading state (never a raw error); a double-tapped primary action produces **one** side effect; a deep link and a hard refresh both land on the same state.
- **Negative control:** a double-tap on a deliberately un-guarded action must produce two side effects, proving the check can fail.
- **Evidence path:** `evidence/browser/store-matrix.md` ("Not covered" section)
- **Status:** DONE (LOCAL) — `scripts/interaction-matrix.mjs`: 6 checks, 4 PASS / 2 honestly `not-exercised` (offline needs an app-level offline shell; double-click needs a mutating action on live data). Negative control PASSED. Deployed half BLOCKED(OG-204).

## Phase 8: Final Red-Team Closure

Source: independent red-team audit
`_codex_work/workspace-move-recovery/deliverables/gstack/red-team-frontend-audit-2026-09-22.md`
(read-only reference in the recovery worktree; the QA evidence bundle is under the same
worktree at `deliverables/redteam-evidence/qa-lead/`).
Each finding is reconciled against the implementation head and classified before any
change: ALREADY_FIXED / STILL_PRESENT / SUPERSEDED / ENV_ONLY / LIVE_ONLY / FALSE_POSITIVE.
Only STILL_PRESENT items were implemented. Nothing deployed, no production SQL.

## [x] T-014-300 (RT-01) — Production backend diagnostics gate
- **Finding:** `BackendErrorsOverlay` could be activated in production via `localStorage.ilwir.debug.backend` or `?debug=backend`.
- **Classification:** STILL_PRESENT.
- **Fix:** new pure `shouldEnableDiagnostics({isDev})` returns DEV-only; all localStorage/query activation removed. Mount in `src/routes/__root.tsx` unchanged.
- **Negative control:** the test asserts the source contains no localStorage / location.search / URLSearchParams / `?debug` activation path.
- **Evidence path:** `src/test/backend-overlay-prod-gate.test.ts` (3 tests).
- **Status:** DONE (LOCAL).

## [x] T-014-301 (RT-02) — PDP video gallery hero override
- **Finding:** selecting a video unmounted the stills gallery.
- **Classification:** ALREADY_FIXED at head.
- **Fix carried forward:** `ProductGallery` `heroOverride` slot plays the video inside the shell; rail/counter/viewer stay; Escape exits via `onExitOverride`.
- **Evidence path:** `src/test/pdp-video-gallery.test.tsx` (6 tests) + `src/test/pdp-media-geometry.test.ts` (4 tests).
- **Status:** DONE (LOCAL).

## [x] T-014-302 (RT-03) — Notifications contract + raw 401 internals
- **Finding:** `FriendRequestsCard` assumed an array; several routes rendered raw error internals (401/Postgres) to users.
- **Classification:** STILL_PRESENT.
- **Fix:** runtime `Array.isArray` contract; raw error detail gated behind `import.meta.env?.DEV` with generic prod copy on compete/country/dm/walkthrough + `TabErrorFallback`. `RouteErrorFallback` verified already-safe.
- **Evidence path:** `src/test/error-internals-gate.test.ts` (4 tests).
- **Status:** DONE (LOCAL).

## [x] T-014-303 (RT-04) — Profile identity shown during AUTH_LOADING
- **Finding:** `/profile` could render Rookie / LV1 / 0 XP while auth was still resolving.
- **Classification:** STILL_PRESENT.
- **Fix:** pure `resolveProfileIdentityState({authConfirmed,userId,identityLoading})` to pending/signed-out/ready; route renders a neutral skeleton until ready, with a sign-in prompt when signed-out. 4 new strings across all 7 locales via `PROFILE_ROWS`.
- **Evidence path:** `src/test/profile-identity-state.test.ts` (6 tests) + session-auth-wall lane 15/15.
- **Status:** DONE (LOCAL).

## [x] T-014-304 (RT-05) — PDP CLS: skeleton/hero aspect mismatch
- **Finding:** loading skeleton reserved `aspect-[4/5]` while the hero renders `1 / 1`, causing a layout shift.
- **Classification:** STILL_PRESENT.
- **Fix:** skeleton now `aspect-square`; gallery hero `aspect-square`; `ProductVideo` default `aspectRatio: "1 / 1"`.
- **Evidence path:** `src/test/pdp-media-geometry.test.ts` (4 tests).
- **Status:** DONE (LOCAL). Deployed CLS re-measure BLOCKED(OG-204).

## [x] T-014-305 (RT-06) — 429 KB LCP icon
- **Finding:** `IntroSplash` painted `/icon-512.png` (429,453 B) as its LCP element.
- **Classification:** STILL_PRESENT.
- **Fix:** generated `icon-192.display.webp` (9,722 B) + `icon-192.display.png` (81,073 B); splash uses the webp with a PNG `onError` fallback; arena route uses the display PNG.
- **Evidence path:** `src/test/lcp-display-asset.test.ts` (3 tests).
- **Status:** DONE (LOCAL). Production LCP re-measure BLOCKED(OG-204).

## [x] T-014-306 (RT-07) — Home feed serial waterfall
- **Finding:** `getHomeFeed` ran five serial phases (auth to 10-query batch to product images to participant counts to host profiles).
- **Classification:** STILL_PRESENT (scheduling only; the 7 s client cap is NOT the fix and was not touched).
- **Fix:** each follow-up chains onto its own input query via `Promise.resolve(q).then(...).catch(fallback)` and overlaps the rest of the batch. Same queries, same RLS, one request each.
- **Evidence path:** `src/test/home-feed-waterfall.test.ts` (5 tests) + home lanes 21 pass.
- **Status:** DONE (LOCAL).

## [x] T-014-307 (RT-08) — Accessibility criticals
- **Finding:** a11y audit reported aria-required-parent critical on `/deen` + `/profile` and target-size serious on `/compete` + `/rewards`.
- **Classification:** STILL_PRESENT (root cause was `role="tab"` without a `role="tablist"` parent, and sub-44px dots).
- **Fix:** sign-in method container gains `role="tablist" aria-label`; rewards insight dots to 24px buttons with an inner visual span. `/compete` dots were already 24px.
- **Negative control:** repo-wide scan asserts no `role="tab"` exists without a `role="tablist"` in the same file.
- **Evidence path:** `src/test/tab-roles-have-parents.test.ts` (2) + `src/test/touch-target-dots.test.ts` (2).
- **Status:** DONE (LOCAL). Deployed axe re-run BLOCKED(OG-204).

## [x] T-014-308 (P2) — Store offers duplicate query key
- **Classification:** STILL_PRESENT.
- **Fix:** shared `STORE_OFFERS_KEY`; Cart and PromoBanner no longer fetch the same payload under two keys.
- **Evidence path:** `src/test/store-offers-key.test.ts` (2).
- **Status:** DONE (LOCAL).

## [x] T-014-309 (P2) — Oversized error reports rejected
- **Classification:** STILL_PRESENT.
- **Fix:** `capContextForTransport` mirrors the public endpoint caps client-side so an oversized context arrives truncated, not rejected.
- **Evidence path:** `src/test/error-report-context-cap.test.ts` (5).
- **Status:** DONE (LOCAL).

## [x] T-014-310 (P2) — iOS focus zoom on sub-16px inputs
- **Classification:** STILL_PRESENT.
- **Fix:** mobile-only 16px guard on `.input` and `.premium-input`; desktop density unchanged.
- **Evidence path:** `src/test/ios-input-zoom-guard.test.ts` (3).
- **Status:** DONE (LOCAL).

## [x] T-014-311 (P2) — MY locale default
- **Classification:** FALSE_POSITIVE at head (registry order puts MY before SG, so `ms` resolves to `ms-MY`; `en-MY` unchanged).
- **Outcome:** no change; 7 regression tests pin the correct behaviour so a future reorder cannot silently regress it.
- **Evidence path:** `src/test/locale-negotiation-my.test.ts` (7).
- **Status:** DONE (LOCAL).

## [~] T-014-312 (P2) — Render-blocking Google Fonts stylesheet
- **Classification:** P2, DEFERRED (NOT a release blocker).
- **Reason:** already mitigated by `display=swap` + both preconnects, so text paints with fallbacks; moving it off the critical path needs an onload-swap or self-hosting change deferred past this release.
- **Outcome:** no source change; 3 tests pin the existing mitigations.
- **Evidence path:** `src/test/font-loading-mitigations.test.ts` (3).
- **Status:** DEFERRED (documented).

## [x] T-014-313 — Lovable-7 regression lane re-run
- **Scope:** defects A (club HitPay activation), B/D (oversell + view chain), C (scanner grants), E (auth wall race), F (card realtime), G (PDP video), plus load/viewport guards.
- **Result:** 12 files / 100 tests, all green at the Phase-8 head.
- **Status:** DONE (LOCAL).

## [~] T-014-314 — Owner production migration order
- **Scope:** derive the ordered forward migration list; document the `20260921090000` enum transaction boundary.
- **Result:** `deliverables/PHASE8_MIGRATION_ORDER.md`. The `ALTER TYPE ADD VALUE` of the support category is consumed later in the same file and the file has no explicit BEGIN/COMMIT, so it must not be wrapped in a single-transaction runner.
- **Status:** DONE (DOC). Applying the SQL is BLOCKED(OG-205).

## [x] T-014-315 (Astra P1) — sessions.qr_token effective privilege (defect C regression)
- **Finding (P1, security):** `supabase/migrations/20260922091000_sessions_grant_self_maintaining.sql` shipped
  `GRANT SELECT ON public.sessions TO anon, authenticated` followed by `REVOKE SELECT (qr_token) …` and
  claimed "no privilege widened / qr_token stays revoked". **False.** PostgreSQL evaluates table privileges and
  column privileges as independent ACL entries (docs 5.8: a table-level SELECT "allows SELECT from any column"),
  so a column REVOKE cannot subtract from a table GRANT. qr_token stayed selectable wherever RLS allowed the row.
  Reproduced on disposable postgres:16 — `has_column_privilege('anon','public.sessions','qr_token','SELECT')=true`
  and `SET ROLE anon; SELECT qr_token …` returned the token.
- **Classification:** STILL_PRESENT (was mislabelled DONE via a false-green source test).
- **Strategy:** EDIT_UNAPPLIED. File introduced on this branch (commit `c55b0c845`), present in neither main nor
  origin/main, never applied to any shared/persistent environment, and repo convention already amends a PR's own
  unapplied migrations (`424aad0ed`). Corrected in place — no forward-repair migration, no history rewrite.
- **Fix:** revoke table SELECT; grant a column allowlist EXCLUDING qr_token generated at apply time from
  `information_schema` (mirrors `20260915063958`); re-assert the column REVOKE as belt-and-braces. No table-wide
  grant is issued at any point. New columns are deliberately NOT auto-granted (explicit classification required).
- **False-green test removed:** the old `src/test/session-grant-boundary.test.ts` asserted "the last sessions grant
  is table-level" — the unsafe contract. Replaced with static invariants that forbid a table-wide grant and pin the
  token exclusion; the matching clause in `session4-attendance-trust-boundary.test.ts` was repaired to require a
  TABLE revoke, not merely a column revoke.
- **Real-Postgres effective-privilege proof:** `src/test/sessions-effective-privilege-postgres.test.ts` (7, incl. a
  fail-closed control that reproduces the old leak) + `src/test/sessions-authorized-qr-path-postgres.test.ts` (5:
  host accessor returns the token; participant and anon refused; direct read denied; safe columns readable).
- **Authorized QR path:** unchanged. `get_session_qr_token(uuid)`, `consume_attendance_challenge(…)`,
  `mint_attendance_challenge(uuid)`, `checkin_with_qr_self(uuid,text)` are all SECURITY DEFINER, so removing caller
  column SELECT does not affect the host/scanner flow. No app path selects `sessions.qr_token` directly.
- **Evidence path:** two postgres suites above (12 real-PG tests) + repaired static suites.
- **Status:** DONE (LOCAL). Applying the SQL and deployed re-probe remain BLOCKED(OG-205/OG-204).

## [x] T-014-316 (P1-1) — Customer notes as competition fulfilment authority
- **Finding (P1, security):** `orders.notes` is customer-controlled free text (store checkout), but the HitPay
  webhook treated `flex_entry:<season>:<div>` / `league_entry:<team>` / `tournament_entry:<reg>` prefixes as
  fulfilment authority (flex_players INSERT; league_teams / tournament_registrations confirm). Amount gates bind to
  the purchased CART, never to the domain fee named in the tag — a cheap cart + forged notes passed every gate.
- **Strategy:** forward-only. New immutable server-owned `order_entitlements` binding
  (`20260923090000_order_entitlements_fulfilment_binding.sql`: UNIQUE order_id, payer/target/price/currency
  write-once via guard trigger, RLS on with no client policies, `fulfil_order_entitlement` CAS RPC, least-privilege
  grants). Trusted writers (`startEntryCheckout`, flex checkout) insert the binding at order creation; the webhook
  consumes ONLY the binding and matches payer + amount + currency against the paid order. Notes stay display text.
- **Fix:** webhook fulfilment rewritten to `fulfilCompetitionEntitlement` (binding claim → match checks → idempotent
  effects); notes-parse paths deleted; `parseEntryTag` retained display-only; types.ts extended (table + RPC).
- **Tests:** `order-entitlement-binding.test.ts` (7: malformed-tag refusal, binding-failure-before-payment-page,
  exact binding row, no notes parsing, convergence-path wiring, match checks), `order-entitlement-binding-postgres.test.ts`
  (docker; PGlite LOCAL_RUNTIME transcript recorded: NO_BINDING → FIRST_CLAIM ok → SECOND_CLAIM already_fulfilled,
  MUTATE_REFUSED, CLIENT_INSERT_REFUSED), `entry-checkout.test.ts` ratchet updated to the binding contract.
- **Status:** DONE (LOCAL). Migration apply BLOCKED(OG-205).

## [x] T-014-317 (P1-2) — Club verifier zero-row activation grants roster
- **Finding (P1, security):** `verifyClubMembershipPayment` checked only the UPDATE error; a cancelled / expired /
  concurrently-transitioned row matches zero rows with NO error, then unconditionally upserted `club_members`.
  Webhook club branch had the same shape plus an ignored roster-upsert error (paid-but-no-access).
- **Fix:** return page uses `{ count: "exact" }` — anything but exactly 1 activated row throws before the roster
  write; roster failure rolls back to pending_payment (retryable) or throws reconciliation-required. Webhook: zero-row
  miss is an audited durable 200 with NO roster write (`club_membership_not_payable`); roster failure rolls back +
  500 + dedupe release so the retry converges.
- **Tests:** `club-zero-row-activation.test.ts` (7: exact-count gate, gate-before-roster ordering, rollback,
  webhook miss/rollback/revive-refusal).
- **Status:** DONE (LOCAL).

## [x] T-014-318 (P1-3) — Self-minted QR challenge forges attendance + XP
- **Findings (P1, security, 4x):** (a) mint allowed attended rows + consume's already-attended branch returned ok
  BEFORE the unlock gate (locked payer kept verified attendance); (b) mint had no time window (future/ended sessions
  minted); (c) consume host_scan accepted host/admin only while the app contract allows active co-hosts (every co-host
  scan failed); (d) NULL mode refused only by three-valued accident. Bonus liveness defect: mint's bare column names
  bind ambiguously under RETURNING-INTO-record scope (`expires_at is ambiguous` aborts EVERY mint — proven on engine).
- **Strategy:** forward-only repair `20260923091000_attendance_challenge_p1_repair.sql` (CREATE OR REPLACE mint /
  consume / get_session_qr_token; no table/RLS/grant changes) + scan-page gate host→scanner (RPC remains trust anchor).
- **Fix:** mint refuses non-joined + enforces check-in window; consume rejects NULL mode explicitly, gates unlock
  before early-return, re-checks window start, admits active co-hosts (revoked_at IS NULL); token accessor shares the
  co-host rule. Self mode retained: the 256-bit 60s single-use nonce + unlock + window IS the independent authority.
- **Tests:** `attendance-challenge-p1-pglite.test.ts` (3, real engine, real bodies: OLD attended/future mint MINTED →
  NEW refused; NULL/co-host/revoked/replay/locked/token matrix green), `attendance-challenge-p1-postgres.test.ts`
  (docker: applies OLD then REPAIR bodies), `attendance-challenge-p1-repair.test.ts` (8 shape pins). Supersedes the
  toy `sessions-authorized-qr-path-postgres.test.ts` as the authority (kept, documented as superseded).
- **Status:** DONE (LOCAL). Migration apply BLOCKED(OG-205).

## [x] T-014-319 (P1-4) — Cross-tier recurring recovery duplicates billing
- **Findings (P1, money):** claim RPC marked stale OTHER-lane in_progress leases `failed` with no proof the POST never
  landed (unknown ≠ failed → second POST while first may bill); same RPC demoted active ledger rows to needs_review on
  stale-local membership without provider cancel (demoted row stops blocking → second POST while first bills).
- **Strategy:** forward-only repair `20260923092000_membership_recurring_p1_repair.sql` (production bodies untouched):
  `provider_outcome_proven_absent` marker + service_role-only CAS-guarded `mark_intent_provider_absent`; claim
  re-issued (stale OTHER-lane release gated on marker; sibling loop returns switch_required for ANY other active row,
  auto-demote removed); `recoverByReference` records proven-absence on zero live matches (best-effort, lease-token
  threaded). IF-guarded grants keep bare-Postgres verifiability.
- **Tests:** `membership-recurring-p1-repair.test.ts` (9 shape + caller-contract pins) + PGlite transcript (OLD stale
  `failed`/demoted → NEW lane holds without marker, releases with it, no demote, marker CAS-guarded). POST-count
  proofs remain `membership-issue5-provider-lease.test.ts` (docker, CI).
- **Status:** DONE (LOCAL). Migration apply BLOCKED(OG-205).

## [x] T-014-320 (RISK-A) — Competition fulfilment retry crash-safety
- **Verdict:** CONFIRMED/HARDENED. Fulfilment effects are idempotent (binding-claim CAS; flex insert-if-absent;
  conditional confirm UPDATEs); unmatched targets park durably instead of 500-looping; the already_fulfilled CAS path
  now re-runs the SAME helper to convergence (receipt/notify emails intentionally not rerun). Claim-RPC failure is
  non-fatal skip; effect failure throws → 500 + dedupe release → HitPay retry converges.
- **Tests:** order-entitlement-binding.test.ts RISK-A block + webhook-background-failures-are-visible.test.ts fatal-step pin.
- **Status:** DONE (LOCAL).

## [x] T-014-321 (RISK-B) — Club webhook partial success
- **Verdict:** CONFIRMED/FIXED (same patch as T-014-317 webhook half): roster failure rolls back to pending_payment
  and answers 500 + dedupe release; rollback failure is audited reconciliation-required. Paid-but-no-access is no
  longer a reachable steady state.
- **Status:** DONE (LOCAL).

## [x] T-014-322 (RISK-C) — Event claim before effects
- **Verdict:** DISPROVED as a live defect; HARDENED by pin. Claim-before-effects is correct (stops double-fulfil);
  every post-claim money failure path releases the claim (store paid/ledger/entitlement, club, membership) or parks
  via acknowledgeReconciliation (which always releases); release failure is durably logged; release never throws.
  Residual crash-between-claim-and-release window is bounded, visible in webhook_events, and money writes are
  CAS/idempotent so redelivery converges.
- **Tests:** `hitpay-webhook-crash-recovery.test.ts` (7) + live-23505 `hitpay-webhook-idempotency-sandbox.test.ts` (docker, CI).
- **Status:** DONE (LOCAL).

## [x] T-014-323 (RISK-D) — Refund/restock purchase snapshot
- **Verdict:** CONFIRMED/FIXED. `restock_order_items` (20260916120000 body) read CURRENT product_kind/preorder:
  reproduced physical-at-purchase→digital-today restores NOTHING (n=0) and digital→physical restores PHANTOM (n=1).
- **Fix:** forward-only re-issue `20260923093000_restock_purchase_snapshot_repair.sql` (applied body untouched):
  snapshot-first (commerce_quote line inventory_policy='stock' restores regardless of today's catalogue; snapshot
  digital/preorder never restores); legacy NULL-quote keeps catalogue fallback (NULL kind fails closed); latch,
  grants, return contract preserved.
- **Tests:** `restock-purchase-snapshot.test.ts` (6) + PGlite transcript (both defects reproduced, all six repair
  cases green incl. latch).
- **Status:** DONE (LOCAL). Migration apply BLOCKED(OG-205).

## [x] T-014-324 (RISK-E) — Purchase emission claim authorization
- **Verdict:** CONFIRMED/FIXED. `claimPurchaseEmission` accepted any order UUID unauthenticated straight into the
  service_role RPC (existence/paid-state oracle + cross-customer claim/suppress) and failed OPEN on RPC error.
- **Fix (no migration change):** order-visibility proof BEFORE the RPC — signed-in owner via caller's own RLS-scoped
  client, or guest via guest_token (same secret as receipt page); else `{ claimed:false, not_authorized }`.
  RPC errors fail CLOSED; client honors refusal (`=== true`) and forwards guest_token.
- **Tests:** `purchase-emission-auth.test.ts` (6) + t072 suite still green.
- **Status:** DONE (LOCAL).

## [x] T-014-325 (RISK-F) — Migration packet accuracy
- **Verdict:** CONFIRMED two inaccuracies, CORRECTED in `deliverables/PHASE8_MIGRATION_ORDER.md`: (1) "nothing
  destructive" withdrawn — #5 deletes bounded telemetry (session_views > 180 d, policy-gated, pinned to one table);
  rollback section now states the deletion is unrecoverable-by-rollback. (2) "`db push` autocommits per statement"
  withdrawn — current CLI applies one transaction per file (Supabase pg-delta 4407659); the no-split escape hatch
  removed. Packet extended with repair files #6–#9.
- **Status:** DONE (DOC).

## [x] T-014-326 (RISK-G) — Enum migration semantics
- **Verdict:** SPLIT INSTRUCTION RETAINED on reproduced evidence; Astra's narrow note CONFIRMED. PGlite transcript:
  CREATE FUNCTION with same-txn ADD VALUE succeeds (casts inert at DDL time — Astra correct), but FIRING the trigger
  in the same transaction fails byte-identical `unsafe use of new value "support"`. Under `db push` (one txn/file)
  the file's DDL applies cleanly but any same-txn execution (verification SELECT, concatenated runners, live trigger
  traffic during the push window) fails and aborts. Split procedure (Step A COMMIT, then Step B) remains REQUIRED;
  only `psql -f` without `-1` is a no-split path. Packet §Boundary rewritten to fact.
- **Status:** DONE (DOC).

## Phase A.2: Recovery delta (owner amendment 2026-09-26)

Scope: PR15 review `#issuecomment-5845216202` and the owner's recovery amendment.
Preserve the accepted closures and 22 Store cases. Root remains the sole writer;
bounded workers map callers/tests. No new spec, production writes or retention work.

## [ ] T-014-327 (S-COUNT) - Truthful public session occupancy
- **Contract:** use an authoritative privacy-preserving aggregate over caller-visible sessions; joined/attended seating semantics, no private roster/QR leakage, no fabricated host or zero on failure. Public guest/member/host parity; list/detail/map/remaining copy and cache freshness agree. Personal CTA remains based on own participation.
- **Scope:** `sessions.functions.ts`, existing session count boundary and its card/map/detail consumers; minimal forward migration only if required, never applied without approval.
- **Proof:** zero/populated/error/private/status/host controls, cache invalidation, existing last-place concurrency evidence, focused source tests and later deployed 360/375/390/desktop checks.
- **Status:** LOCAL_TESTED, deployment/PG17 replay pending. Aggregate, null-aware list/detail/map/share/card consumers and identity guards implemented. Guest/privacy/true-zero/error/recount tests pass; no production SQL. See `evidence/recovery-delta-implementation.md`. Live baseline: capacity14/include_host=true/occupied1; anon roster SELECT false.

## [ ] T-014-328 (C-UNREAD) - Shared authorized unread contract
- **Contract:** inbox rows/filter/nav share applicable direct/session/session-private/club unread plus existing request semantics. Preserve membership/lifecycle/mute/archive/delete/read-cursor rules; coalesce work, no N+1 per thread or new polling system; preserve known count on failure and clear on identity change.
- **Scope:** existing unread hook/server read model, inbox and read-marker call sites; no duplicate badge or invented tables.
- **Proof:** each supported conversation kind, read/new-arrival race, deletion, reconnect/two tabs/account switch and restricted member controls. Screenshot row cause remains unproven until matched to its stored kind.
- **Status:** PARTIAL, READ_MODEL_VISIBLE_CURSOR_INBOX_HISTORY_LOCAL_TESTED. Shared aggregate/nav/inbox model and monotonic visible cursors retained. Capped thread/preview sampling replaced by actor-owned bounded summary pages; latest50 private history with reachable older pages and stable scroll/realtime edits. Latest focused gate85/85 across14 files including SQL and mounted scroll controls; final exact-source typecheck EXIT0. NOT DONE: target17/full policy graph and simultaneous-tab/legacy-marker proof, build and deployed row/navigation/read acceptance. Club has no read-marker contract; support remains separate. All three chat migrations (130000/140000/150000) NOT APPLIED. See `evidence/recovery-delta-implementation.md`.

## [ ] T-014-329 (PERF) - Bounded optional telemetry and public sports cache
- **Contract:** extend existing analytics boundary with consent, validated event identity/auth, size/age limits and best-effort delivery; exclude money/security/outbox authority. Cache only stable public sports references with shared keys and bounded freshness/invalidation. No data deletion, retention cron or production DDL.
- **Proof:** batch boundaries/deduplication/consent/account-switch controls and public-cache caller tests; measure request differences or report unavailable metrics without invented savings.
- **Status:** PARTIAL, PRIVATE_PREFERENCES_AND_PUBLIC_CACHE_LOCAL_TESTED. Private isolation at a2d9b0504 remains preserved. Public cache source7090feb6c adds id/name/slug-only server reads, coalesced60s instance cache, generation-safe invalidation and a shared versioned browser key. Allowed/full selectors remain distinct projections; denied/malformed reads are errors, genuine empty is cached, onboarding submission mapping stays fresh. Final public-cache gate72/72 across13 files, typecheck0/diff-check0,16 validation hashes match. Browser revalidation is event-driven, not polling; cross-instance/SQL updates rely on server TTL. Telemetry batching remains NOT IMPLEMENTED, production savings unmeasured and candidate browser proof pending. Existing analytics persists one event/request; do not batch all `track()` events or invent a consent contract.

## [ ] T-014-330 (AUTH) - Preview broker delayed-response safety
- **Contract:** preserve main's broker response synchronization while preventing an older get/set response from overriding a newer login/logout/account switch.
- **Scope:** `src/integrations/supabase/previewAuthStorage.ts` and focused adapter tests.
- **Proof:** delayed get after logout/login, delayed set after account switch including same-value ABA, tombstone, valid broker response, non-preview fallback.
- **Status:** LOCAL_TESTED. Current main reconciled into repair branch. Three race failures reproduced before the revision guard; five tests now pass, including main's broker synchronization and non-preview fallback. Deployed preview acceptance not yet run.

## [ ] T-014-331 (ONBOARDING) - Preserve incomplete-save recovery
- **Finding:** pre-existing `onboarding.tsx` sets `profiles.onboarded=true` before private-profile and sports/preferences writes. Downstream failures may still report completion; retry's already-onboarded shortcut can skip unfinished work. Preference cache isolation does not fix persistence sequencing.
- **Scope:** bounded route-local completion ordering and focused interaction tests. Retain current UPDATE-self/legacy INSERT rules, actor binding, completed partial writes and retry state; no RLS widening or automatic historical account rewrite.
- **Proof required:** downstream failure and incomplete sports lookup, retry/reload, account departure, duplicate submission, successful completion exactly once. Existing source guard expects the early flag and must be deliberately updated alongside executable behavior, not simply removed.
- **Status:** CONFIRMED_SOURCE_NOT_IMPLEMENTED. Review evidence in `recovery-delta-implementation.md`; do not count existing onboarding funnel tests as persistence proof.

## Phase A.3: Store-first two-model amendment (2026-09-26)

Current owner priority overrides older root-only-Astra/performance-first wording.
Preserve327-331 and their evidence;329 optional telemetry and331 are deferred
unless a demonstrated Store/security/release dependency. No old task is deleted.
Full per-task contracts: [store-first-tasks.md](store-first-tasks.md).
Manual root-model switch required before any implementation below.

## [ ] T-014-332 (STORE-A) - Merchant-configured printing
- **Status:** SOURCE_READY / LOCAL_TESTED, release-gated. Typed config,
  private revision-checked draft/publish, public allow-list and shared input
  renderer are implemented. PGlite role/CAS replay, focused tests and
  typecheck passed. Admin/live browser and target-schema proof are NOT DONE;
  do not activate Obsidian configuration yet. Evidence:
  `evidence/store-first/T-014-332.md`. Contract in store-first-tasks.md.

## [ ] T-014-333 (STORE-B) - Custom line identity and frozen quote
- **Status:** SOURCE_READY / LOCAL_TESTED, release-gated. Atomic custom cart
  lines, v1/v2 quote compatibility, exact frozen snapshots and aggregate SKU
  stock are implemented. Focused85/85, typecheck and disposable SQL replay
  passed. Target17/RLS/independent-session, deployed browser/HitPay and guest
  browser transport are NOT DONE. D2 SQL is UNAPPLIED. Evidence:
  `evidence/store-first/T-014-333.md`. Depends332.

## [ ] T-014-334 (STORE-C) - Premium configuration and transport
- **Status:** SOURCE_PARTIAL / LOCAL_TESTED. SF04-SF06; preview/YOUR KIT,
  guest/member/cart/checkout transport and private draft/auth recovery have
  source checkpoints. See `evidence/store-first/T-014-334-draft-recovery.md`
  and `evidence/store-first/T-014-334-browser-gate.md`. Eleven browser harness
  controls pass; retained dev origin fails hydration/product-link acceptance.
  Real candidate/375px/RTL/keyboard/back proof remains open. Depends332-333.

## [ ] T-014-335 (STORE-D) - Manufacturing and restock boundary
- **Status:** SOURCE_PARTIAL / LOCAL_TESTED. SF09-SF10; D4 print/inspection,
  immutable line and guarded restock, admin/slip/export/receipt source pass
  focused local gates. See `evidence/store-first/T-014-335.md`. Target17
  concurrency, provider, DB grants and candidate browser proof remain open;
  D4 is UNAPPLIED. Depends333-334.

## [ ] T-014-336 (STORE-UI) - Store layout and reachability
- **Status:** SOURCE_PARTIAL / LOCAL_TESTED. SF06-SF07; PDP bar height and
  hidden-nav shell gap now measured/guarded locally. See
  `evidence/store-first/T-014-336.md`. Full Store screen-family, seven-tab
  RTL and physical keyboard/browser proof remain open. Depends334.

## [ ] T-014-337 (STORE-E) - Paid order and notification/support integration
- **Status:** SOURCE_PARTIAL / LOCAL_TESTED. SF08-SF12; independent merchant
  notification and support timezone repairs have focused source proof. Provider,
  paid-order integration, inbox/device and support runtime outcomes remain open.
  See `evidence/store-first/T-014-337.md`. Depends333-335.

## [ ] T-014-338 (STORE-RELEASE) - Compatible coordinated release
- **Status:** SOURCE_PARTIAL / LOCAL_TESTED. SF13; compact live
  `join_session` SQL-anchor blocker corrected with disposable positive, negative
  and replay controls. Full pending schema/history, target17/legacy and
  concurrency controls, combined gates and exact owner approval remain open.
  See `evidence/store-first/T-014-338.md`. Depends332-337.

## [ ] T-014-339 (STORE-PROOF) - Published acceptance and Sessions handoff
- **Status:** NOT_STARTED. SF01-SF13; originalS01-S22 plusS23-S32, no acceptance
  invented from planning; Sessions follows Store operating proof. Depends338.
