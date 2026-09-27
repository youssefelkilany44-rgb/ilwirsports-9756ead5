# Store-first execution-grade tasks

Canonical status headings are appended to tasks.md. All eight start NOT_STARTED.
These task contracts incorporate store-first-spec.md and decisions D1-D5 in
store-first-plan.md. The original task IDs and runtime cases are preserved.

## Common mandatory execution contract

- Owner manually switches the root model before Phase B. Luna/Sol is then the
  primary writer/reviewer/integrator, not a read-only subordinate. Verify actual
  model/effort; do not claim a self-switch. Effective plugin routing must not call
  an expensive saved planner for each turn. Use supported task-level overrides.
- Same repair checkout/branch/PR15. One writer, one browser controller, one heavy
  test/build command. At most two bounded cheap workers only for nonoverlapping
  owned files; each gets scope/invariant/forbidden changes/tests/evidence and
  returns DID / FILES / TESTS / RISKS / NOT DONE. Root reviews the actual diff.
- No resetting old work, weakening assertions, generated version churn, secrets,
  blind git add -A, new dependency/server/worktree or product redesign. Branch
  checkpoints remain authorized; main/SQL/Publish require exact coordinated gate.
- Before editing a task, reproduce the relevant failing invariant or state that
  it is an additive feature test. Run positives and negatives, read errors, then
  review the diff. Existing same-input evidence is reusable, not rerun by ritual.
- Each evidence file records source SHA/diff, input/actor alias, exact command,
  result/exit, artifact path, positive+negative controls, limitations and cleanup.
  Never persist auth tokens, raw private printing/customer messages or provider
  credentials. Approved QA sample names are not real customer data.
- Paths below are repository-relative in the assigned worktree. `proposed` means
  create only during implementation. Stop on an unresolved business/security
  ambiguity or unexpected concurrent source edits, not on a routine compiler bug.
- Chosen skills reside at `C:\Users\joo\.claude\skills\<name>\SKILL.md`.
  They are selected for Phase B, not all invoked in Phase A; read only the 1-3
  needed for the active family and record actual invocation/version.

### Executable command convention

From the verified implementation worktree, Node and existing local tool paths were
found on disk. Use `node node_modules/vitest/vitest.mjs run <listed files>` for
focused tests, `node node_modules/typescript/bin/tsc --noEmit` for typecheck and
`git diff --check` for whitespace. Do not invoke pretypecheck/bump-version scripts
incidentally. Existing dependency mismatch? Use the already established validation
checkout `C:\Users\joo\AppData\Local\Temp\opencode\ilwir-validate-a37b96d`
only after recording source/dependency parity and copying the explicit owned
changes by the established workflow. Do not create another environment or call a
stale validation tree exact-source evidence. Newly proposed tests below must be
created and actually run, never claimed to exist now.

Final combined gate after all source tasks: direct typecheck; `node
node_modules/vitest/vitest.mjs run`; `node --max-old-space-size=8192
node_modules/vite/bin/vite.js build`; `git diff --check`. Inspect version-stamp
side effects, restore only generated files from this own run where appropriate,
record clean committed input SHA and output identity. One full gate, then bounded
repair/recheck; no broad suite after every small change. TestSprite only after
deployed identity/configured target/auth and cost authorization are verified.

## T-014-332: P1 / Merchant-configured printing (SF01-SF02)

**Outcome/objective:** staff configure and preview supported inputs; public users
see only intentional published config, with all three Obsidian modes included.
**Dependencies:** manual Phase B switch; owner rules already resolved.
**Verified scope:** store-product-schema.ts; admin.functions.ts product draft and
publish functions; store-public-catalogue.server.ts constants/hydration;
components/store/types.ts; admin.store.products/-product-dialog.tsx;
store-preview.functions.ts. **Proposed:** product-personalization.ts and D1 forward
configuration migration. Do not modify immutable applied migration bodies.
**Input/actor:** strict version1 typed schema, expected draft revision/product ID;
admin/store_manager via existing assertStaff. Public readers have no writer role.
**Invariants/compatibility:** D1/SF02; absent config preserves plain products;
config-only save preserves unrelated draft sections; public allow-list remains
closed; generic metadata/upsert cannot bypass publication. Zero surcharge only.
**Steps:** implement shared parser/canonicalizer; extend private draft/live typed
columns and atomic revision-aware publication; add product editor/preview;
explicit safe public projection; prepare (do not activate) Obsidian configuration.
**Positive/negative tests:** valid modes, lowercase->uppercase/counter, `07`/`00`,
12 chars; reject13, blank/punctuation-only required name, controls, accents,
non-ASCII digits, unknown fields, cross-product/stale revision, price injection,
member config edit and public draft/provenance reads. Two simultaneous publish
requests cannot consume a newer draft. Unrelated FAQ/pillars survive config edit.
**Commands:** focused convention with proposed
`src/test/product-personalization.test.ts`,
`src/test/product-personalization-publish.test.ts`, plus existing
`src/test/public-catalogue-boundary.test.ts`,
`src/test/store-staging-truth.test.ts`, `src/test/store-product-truth.test.ts`.
**Runtime/DB proof:** disposable migration replay with real role ACLs and public
view reads; later owned admin save/preview/publish vs guest/member negative read.
**Skills:** database-migrations, security-review, react-testing.
**Evidence:** `evidence/store-first/T-014-332.md`.
**Done:** tests+typecheck and reviewed private-draft/public-config contract;
activation remains owner-gated. **Stop:** incompatible target grant/schema or
existing publish workflow needs broader change; document exact dependency.
**Exclude:** priced add-ons, generic builder, live catalogue edits, importer changes.

## T-014-333: P0 / Custom lines, quote binding and shared stock (SF03-SF05)

**Outcome/objective:** YUSUF/07 and ALI/10 remain separate paid lines for one SKU;
the combined inventory demand cannot oversell or bypass quote integrity.
**Dependencies:**332 parser/schema contract. **Verified scope:** cart.functions.ts,
guest-checkout.functions.ts, commerce-quote.ts, commerce-quote.server.ts,
commerce-quote.functions.ts, commerce-order.server.ts, orders.functions.ts and
existing quote/inventory SQL definitions. **Proposed:** D2 line migration;
personalization-aware DB validation/RPC helpers contained in that forward file.
**Input/actor:** D2 submitted line, authenticated cart owner or existing guest
order capability; server owns product/config/price/hash. No client-supplied price.
**Invariants/compatibility:** legacy v1 frozen quotes still resume unchanged;
null config/plain cart retained; config-key cannot be forged through direct cart
DB access. DB finalizer independently checks line/snapshot equality. Current
SUM-by-SKU stock lock order is preserved. Canonical JSON deterministic client,
server and SQL; labels are snapshot output, never money authority.
**Steps:** enumerate variant-only consumers; add compatible columns/uniqueness;
atomic same-line cart increment; update serializers/resolvers/existence guard;
version quote/hash and finalizer; freeze immutable snapshots; prevent edits after
freeze; verify paid/refund/receipt selectors carry data without extra public access.
**Tests:** distinct/identical/mixed cart, concurrent identical add, tampered key,
tampered name/hash/item, missing/extra/reordered lines, server amount, v1 legacy,
stale publish race, guest wrong token, last-unit across two prints, reservation
release once, preorder/digital no finite-stock decrement, gift-config bypass.
**Commands:** focused convention with existing commerce-quote.test.ts,
commerce-quote-resolver.test.ts, commerce-order-writer.test.ts,
commerce-final-unit-race.test.ts, commerce-payment.test.ts (all src/test), plus
proposed `src/test/personalized-commerce-lines.test.ts` and
`src/test/personalized-commerce-migration.test.ts`.
**DB/provider proof:** real migration replay/role negatives plus independent
target17 sessions for stock/cart/finalization races; S09-S11/S25-S28 after release
prove provider order linkage. PGlite alone is not concurrent target proof.
**Skills:** postgres-patterns, security-review, engineering-payments-billing-engineer.
**Evidence:** `evidence/store-first/T-014-333.md`.
**Done:** both distinct line snapshots are tamper-bound and tests pass without
regressing v1 or stock. **Stop:** legacy rows cannot satisfy additive migration,
unproven ownership or new live-money behavior. **Exclude:** rewrite pricing,
payment rail expansion, new quantity limits or existing migration edits.

## T-014-334: P1 / Premium configuration and end-to-end transport (SF04-SF06)

**Outcome/objective:** configure/review a trustworthy kit; refresh/login/error
recovery does not silently lose printing or merge lines.
**Dependencies:**332-333. **Verified scope:** ProductDetail.tsx,
useAddToCartFlow.ts, types.ts, routes/cart.tsx, checkout.tsx, checkout.guest.tsx,
checkout.success.tsx and admin.store.preview.checkout.tsx. Inventory quick-add/
gift/preview consumers before editing. **Proposed:** shared ProductPersonalization
and PersonalizationSummary components; actor-scoped guest draft helper.
**Input/actor:** shared form emits SF02 canonical values, variant/quantity/revision;
guest draft ID is opaque, member cart writes remain authenticated. Browser preview
mode is not HitPay sandbox settlement; verify current `mode` branch explicitly.
**Invariants:** exact name/number never in URL/analytics/log, input and shipping
name independent; stale quote/config blocks purchase until review; no per-keypress
price requests; quantity>1 prints identical details; plain-product behavior unchanged.
**Steps:** shared labelled form and illustrative/live asset preview; stable YOUR
KIT region with authoritative quote state; unify CTA validation; extend transport
and actor-scoped draft recovery/clear/one-time transfer; guard quick-add; show
custom lines in cart/checkout/receipt. Keep preview actual text exact.
**Tests:** mode switching, uppercase/07, validation/focus, duplicate CTA click,
quantity and package changes, refresh/back/login, account switch, stale draft,
missing storage, preview/live parity, malicious payload and quick-add rejection.
**Commands:** focused convention with proposed
`src/test/product-personalization-ui.test.tsx` and
`src/test/personalization-draft-recovery.test.ts`, plus existing
`src/test/checkout-discounts-order-summary.test.ts` and
`src/test/commerce-order-writer.test.ts`.
**Browser proof:** S23-S28 on owned fixtures; unchanged exact custom payload from
form to frozen order, preview screenshot and keyboard/validation interaction.
**Skills:** react-patterns, react-testing, accessibility.
**Evidence:** `evidence/store-first/T-014-334.md`, `T-014-334-preview.md` and
`T-014-334-draft-recovery.md`. Draft/auth/hydration source is locally tested;
real375px/RTL/keyboard browser matrix remains open. SOURCE_PARTIAL, not done.
**Done:** exact UI->server->receipt data and recovery tested, no hidden bypass.
**Stop:** no suitable jersey asset means use labelled illustrative fallback, not
invent product photo; unclear auth/storage semantics requires targeted resolution.
**Exclude:** 3D renderer, bulk builder, artwork generation, unrelated page redesign.

## T-014-335: P0 / Manufacturing snapshot and irreversible restock guard (SF09-SF10)

**Outcome/objective:** staff manufacture exact ordered print, and a printed return
cannot silently become sellable stock even when refund/reconciliation is retried.
**Dependencies:**333-334. **Verified scope:** orders.functions.ts,
admin.orders.$id.tsx, admin.orders_.$id.slip.tsx, packing-slip.ts,
admin-export.ts, email-templates/order-receipt.tsx, refund/refund-order.ts,
refund/reconcile.ts; restock purchase-snapshot and local-settlement migration
definitions. **Proposed:** D4 manufacturing forward migration and authorized
print-start/inspection server actions within existing order operations boundary.
**Input/actor:** owned paid order-item ID/expected state; staff privilege; explicit
inspection unused/unprinted/sellable attestation. Never trust customer inspection
or a generic order restock boolean for custom lines.
**Invariants:** D4 whole-line batch irreversible marker; identical printed quantity
has one frozen snapshot; refund monetary outcome separate from eligible restock;
mixed same-SKU printed/unprinted lines count independently; direct RPC/DB cannot
clear marker/forge inspection; internal notes stay private. CSV text/07 retained
without spreadsheet formula execution, test actual exported/imported representation.
**Steps:** snapshot displays/receipt/slip/export; monotonic audited print marker;
guard all restock callers/DB function; atomically serialize print vs inspection/
restock; surface per-line skip reasons; preserve partial refund no-auto-restock.
**Tests:** printed/unprinted/uninspected/legacy/plain/preorder/digital, direct role
bypass, duplicate refund, mixed item same SKU, concurrent print/restock, immutable
old order after catalogue change, 07 in PDF/CSV, markup/formula negatives.
**Commands:** focused convention with existing packing-slip-and-carriers.test.ts,
restock-purchase-snapshot.test.ts, restock-reconciliation.test.ts,
hitpay-refund-accounting.test.ts, and proposed
`src/test/personalization-manufacturing.test.ts` and
`src/test/personalization-restock-migration.test.ts` (all under src/test).
**Runtime proof:** S14/S16/S18/S19/S29/S30 authorized manufacturing and refund
provider/ledger/stock readback; target17 separate-session race before rollout.
**Skills:** database-migrations, engineering-payments-billing-engineer, security-review.
**Evidence:** `evidence/store-first/T-014-335.md`.
**Done:** authoritative restock never credits printed inventory; valid refund can
settle independently. **Stop:** conflicting existing refund latch cannot safely
encode mixed-line eligibility; resolve before approval, not via UI-only disable.
**Exclude:** split manufacturing batches, partial inventory-return system, real refunds.

## T-014-336: P1 / Whole Store layout and control reachability (SF06-SF07)

**Outcome/objective:** premium usable configuration/purchase at small widths and
keyboard states, without hiding content underneath sticky UI.
**Dependencies:**334; shell inventory may be read-only in parallel, no shared edits.
**Verified scope:** ProductDetail.tsx; components/layout/{AppShell,BottomNav,
StickyBottomLayout,SafeBottomContainer,StickyActionBar,FloatingActionButton}.tsx;
hooks/use-keyboard-inset.ts; styles.css; Store/cart/checkout/order/support route
families. **Input/actor:** geometry/state fixture for guest/member/staff, not real
customer mutation. **Invariants/compatibility:** reuse tokens and one keyboard
listener; preserve nav visibility and seven destinations, no global spacing hack.
**Steps:** reproduce exact failing state against identified candidate; inspect
visual/layout viewport, safe-area, measured action height and scroll padding;
repair minimum common cause; verify full page including last field/support and
dialogs; review truthful campaign/popularity copy against actual data/expiry only.
**Tests:** width matrix SF07, short height480/568, desktop1280, text200%, RTL,
keyboard, landscape, modal, errors; assert bounds/center and edge hit-testing,
focus and real click, not DOM count; intentionally occluded local fixture must
fail harness. Avoid treating hidden responsive duplicate CTAs as visible failures.
**Commands:** focused convention with existing pdp-sticky-cta-layout-contract.test.ts
and proposed `src/test/store-purchase-layout.test.tsx`. For published measurement,
use installed CUA browser/Playwright DOM/screenshot interface; save numeric
assertion results and screenshots. No new localhost server or browser install.
**Runtime proof:** S31-S32 cover full Store screen family and all seven tabs; real
supported mobile keyboard/device screenshot distinct from emulation. Reset viewport.
**Skills:** accessibility, better-layout, webapp-testing (verify latter paths first).
**Evidence:** `evidence/store-first/T-014-336.md` plus sanitized browser artifacts.
**Done:** measured controls visible/reachable across cases, no new shell regression.
**Stop:** absent device/approved deployment remains BLOCKED proof, not fake pass.
**Exclude:** aesthetic-only whole-app redesign and generic huge z-index fixes.

## T-014-337: P0 / Payment, merchant and notification/support integration (SF08-SF12)

**Outcome/objective:** configured purchase is genuinely paid/operable and the exact
staff/customer gets the required email/device notification and reply.
**Dependencies:**333-335; existing accepted refund/support code is reused.
**Verified scope:** commerce-payment.server.ts, order-paid-transition.ts,
order-status-side-effects.ts, refund modules, notify.server.ts,
support-delivery.server.ts, components/support/SupportChat.tsx, admin order/support
routes and existing webhook/dispatcher callers located before any patch.
**Input/actor:** server-frozen order and signed provider event, owned QA guest/
Free/Plus/Pro/Elite/monthly/yearly/staff/device accounts; personal print not added
to unnecessary provider metadata. Entitlement unavailable is not invented Free.
**Invariants:** paid authoritative only after verified provider, effects once;
pending != paid sale; no delivery failure rolls back settled money; email and push
independent; notes private; correct order/thread deep link and authorization.
**Steps:** map existing real call chain and offered sandbox rails; add focused
integration controls; repair only reproduced gaps; prove staff list/detail/search,
packing/shipping/status, tier/discount/welcome and refund/reconcile boundaries;
recipient resolution, retry and preferences; mark delivery stages separately.
**Tests:** forged signatures/amount/currency/mode/reference; delayed/duplicate/
out-of-order events, abandoned/expired/resumed payments, provider-success/local-
failure; absent token/email independent, invalid token, quiet hours, retry limit,
two staff recipients and two messages, wrong user, private notes, exact deep link.
**Commands:** focused convention with commerce-payment.test.ts,
hitpay-webhook-paid-order.test.ts, hitpay-refund-accounting.test.ts,
support-delivery.test.ts, admin-support-identity.test.ts,
notification-deep-links.test.ts, order-status-chain-audit-notify.test.ts.
Add executable integration tests for new uncovered controls, not only source pins.
**Runtime proof:** S07-S22/S26-S30; inbox receipt and physical-device foreground/
background/closed proof. Correct enabled card/QR rail applicability recorded;
unsupported provider-negative injection remains BLOCKED, no production fuzzing.
**Skills:** engineering-payments-billing-engineer, unified-notifications-ops, email-ops.
**Evidence:** `evidence/store-first/T-014-337.md`.
**Source checkpoint (2026-09-27):** merchant email/push independence,
duplicate-fallback and invalid-timezone support retry fixes LOCAL_TESTED;
order-status notification error reporting LOCAL_TESTED. Read-only target
preflight confirms required Store/support objects absent; task remains open for the payment,
support, provider, inbox and device controls above.
**Done:** source integration gates green; runtime checkbox only after published
provider/inbox/device proof. **Stop:** access/device/provider fixture or new SQL/
risk approval missing; continue independent source task instead of retry loops.
**Exclude:** gateway rewrite, broadcasts/backfills, recurring-membership redesign.

## T-014-338: P0 / Compatible release gate and owner decision (SF13)

**Outcome/objective:** one auditable code/schema/activation release without losing
accepted work or publishing a required-RPC mismatch.
**Dependencies:**332-337 source checkpoints; full affected candidate gates.
**Verified scope:** existing migration nine-file delta, proposed D1/D2/D4 files,
supabase/verify/pr15-release-metadata-readonly.sql, existing release docs/workflows.
**Input/actor:** actual source/main/target history, read-only metadata first; owner
approves exact commit/hash/order/maintenance/recovery. Admin connector is not
permission to apply SQL. **Invariants:** complete pending set, target policies and
legacy state verified; no approved migration replaced; no main force push.
**Steps:** scoped spec-converge; final combined type/full-suite/build; target17
role/concurrency replay; fresh normal Auth/Data API/app-function smoke; capture
backup/prior definitions and runner behavior; compare complete target history and
SHA256 files; inventory main deployment automation; present one exact request.
Do not run read-only preflight's application mutations or provisioning scripts.
**Tests/commands:** common final gates; `git diff --check`;
`git diff --name-only origin/main...HEAD -- supabase/migrations`;
`Get-FileHash -Algorithm SHA256 -LiteralPath <each-reviewed-file>`; existing
read-only SQL queries against approved target, then readback. Negative controls
in disposable DB: missing function/grant, old schema/client, duplicate migration,
failed mid-transaction recovery. No prod negative schema changes.
**Runtime proof:** approved rollout logs, main/Lovable loaded SHA, migration
history/definitions, SANDBOX config and actor smoke, then338 source-ready vs
rollout-ready status separate. **Skills:** database-migrations, security-review,
spec-converge (load actual installed alias, otherwise documented equivalent).
**Evidence:** `evidence/store-first/T-014-338.md` and exact approval packet.
**Done:** independently reviewable compatible candidate; rollout only after owner
approval. **Stop:** unexpected main advance, foreign source edits, unmet cost/
schema/backup/health gate. **Exclude:** LIVE keys, paidCI inferred from proposal,
destructive cleanup, hidden rule bypass or mandatory owner-only Publish click.

## T-014-339: P1 / Published Store acceptance, then Sessions (SF01-SF13)

**Outcome/objective:** complete the Store operating journey with reproducible
evidence instead of source-only completion.
**Dependencies:**338 approved rollout and verified published candidate, owned
fixtures/devices. **Scope:** existing execution checklist plus S23-S32; progress
ledger and scoped convergence evidence only unless a reproduced fix is assigned.
**Input/actor:** QA aliases and exact supported tiers/roles/rails/variants; no
real-customer orders or default resetting of test accounts.
**Invariants:** original22 +10 new=32 cases; blocked/NA never pass; expand subcases
for true pricing/auth branches; preserve old evidence only for identical input/code.
**Steps:** normal login/identity smoke -> catalogue/config -> stock/checkout/
provider -> admin/fulfil/refund -> email/device/support -> layout/shell; save
durable result and cleanup. On failure reproduce, repair narrowly, regression,
review/checkpoint/release within approval and retest original case. Re-converge.
**Commands/proof:** installed browser CUA/Playwright; current authorized provider/
DB readbacks; TestSprite preflight `testsprite --version`, `testsprite auth status`
only if selected, validate configured target because V3 may ignore --target-url.
Paid runs need explicit approval. Physical device and inbox evidence independent.
**Skills:** webapp-testing, testsprite-verify (only if actually used), spec-converge.
**Evidence:** `evidence/store-first/T-014-339.md`, original checklist per-case links.
**Done:** all applicable32 cases and subcases proven or precise approved exception;
then use existing Sessions tasks327/328 and the prior session journey plan, without
rebuilding tested occupancy/chat. **Stop:** external access/cost/release block;
record BLOCKED_WAITING with next executable action. **Exclude:** broad app audit,
new spec, endless docs-only checkpoint loop, invented completion percentage.
