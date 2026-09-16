# Tasks 013 - Store Platform Expansion

**Spec:** [`spec.md`](spec.md) | **Plan:** [`plan.md`](plan.md) | **Data model:** [`data-model.md`](data-model.md)

**Global rules for every task below.**

- Evidence class must be named for every claim. Source pass is not live proof.
- NO agent applies production SQL. Migrations are authored as owner packages (OG-101).
- Do NOT modify: `calculateCommerceQuote()`, `src/routes/api.public.webhooks.hitpay.ts`,
  the order state machine, `restock_order_items` or its privileges, existing RLS policies,
  the 9 paid orders, or anything under Specs 001-012.
  - **Converge amendment 2026-09-17:** two narrow, reviewed exceptions landed on the
    release branch AFTER this rule was written, both under explicit owner mandate with
    named proof — (a) pending-only paid compare-and-set wiring in the HitPay webhook
    (`639feb1e`, ORDER_PAID_TEST 9/9 + typecheck + build + WEBHOOK_COMPLETE yes), and
    (b) physical-only scope for `restock_order_items` (`8108679c5`, 10/10 checks on an
    isolated postgres running the real migration SQL; latch, grants, preorder-skip and
    no-trigger preserved). The rule stands for everything else; any further touch of
    these two boundaries needs the same mandate-plus-proof, evidenced by `git diff`.
- Do NOT create a second store admin area. There are 20+ `admin.store.*` routes already.
- Do NOT regenerate lockfiles (`bun.lock` + `package-lock.json` + `pnpm.overrides` coexist).
- Playwright may fail to launch on the owner machine. CDP evidence is acceptable but must
  be LABELLED as CDP, never reported as a Playwright pass.
- Every task that changes UI must check: loading, empty, error, success, offline, retry,
  authorization, 320/430 widths, light/dark, LTR/RTL, reduced motion, >=44px targets,
  safe area, no horizontal overflow, no indefinite skeleton, no double submit.

---

# Phase 0 - Discovery (BLOCKING, no migration may be authored before this completes)

## T100 [P0] Resolve the media / variant / entitlement table question

**Objective:** know what already exists before adding anything.
**Investigation requirement:** answers data-model Q2, Q3, Q4. Currently UNVERIFIED because
`search_code` returns `incomplete_results` and `admin_list_tables` returns
`schema_read_failed`.
**Method:** local checkout + `supabase/migrations` grep, plus live `information_schema`
read. Do NOT rely on the GitHub code-search tool for absence.
**Deliverable:** a table listing, for product media, variants, and entitlements/boost
grants: table name (or ABSENT), columns, RLS state, policies, and which code reads it.
**Acceptance:** each of Q2/Q3/Q4 answered with a live-object citation.
**Failure condition:** creating a new media or entitlement table while an equivalent one
exists is a defect, not a design choice.
**Proof:** committed under `specs/013-store-platform-expansion/research/`.
**What NOT to modify:** nothing - read-only task.

## T101 [P0] Determine the live storage shape of `product_kind`

**Objective:** decide the migration mechanism for three new kinds.
**Why P0 and blocking:** if it is a Postgres enum, adding values is irreversible and not
fully transaction-safe; if it is text + CHECK, it is a reversible constraint swap. The
wrong assumption produces an unrecoverable production change.
**Method:** live read of `pg_type`/`pg_enum` or the column's `data_type` plus
`pg_get_constraintdef` for any CHECK on `products`. Also capture nullability and default.
**Deliverable:** stated shape + the exact chosen mechanism + rollback statement, or an
explicit no-rollback note if PG makes rollback impossible.
**Acceptance:** T103 may not start until this is recorded.
**Owner gate:** OG-107 if live schema access is unavailable from the implementer's shell.
**Proof:** query text + output.
**Converge status 2026-09-17: PROVEN_LIVE, CLOSED.** Owner-supplied live schema proof
(recorded in `decisions/release-scope-reduction-2026-09-16.md` §2): `product_kind` is
`text` with `CHECK (product_kind IN ('physical', 'power_up'))`. No enum risk; no
capability migration is required to support the closed 2-kind launch, and none may be
authored to add kinds for this release.

## T102 [P0] Inventory the existing store admin capability, route by route

**Objective:** avoid duplicating functionality that already ships.
**Files to inspect:** `src/routes/admin.store.tsx`, `admin.store.products.tsx` +
`admin.store.products/`, `admin.store.preview.*` (index, cart, checkout, `product.$slug`,
`order.$id`), `.collections`, `.offers` + `admin.store.offers/`, `.boosts`, `.homepage`,
`.settings`, `.versions`, `.import`, `.audit`, `.audit-trail`, `.audit-events.$productId`,
`.health`, `.pdp-check`, `.jsonld-check`, `.feed-diff`, `.analytics`, `.automation`,
`.brain`, `.mcp-audit`, `.mcp-control`, `.wishlist`.
**Deliverable:** matrix of spec FR-102 fields x which route already edits them, plus which
lifecycle actions (create/draft/edit/preview/publish/unpublish/archive/duplicate/delete/
restore) already exist and where.
**Also record:** how the three feed builders switch on product kind (answers Q7), and how
`validate_product_jsonld` / `feed_preview_diff` are invoked today.
**Acceptance:** every FR-102 field is marked EXISTS-at-route or MISSING. Phase 3 only
builds the MISSING set.
**Proof:** the matrix, committed.

## T103 [P0] Author the owner migration package for kinds + capability overrides

**Converge status 2026-09-17: POST_LAUNCH (deferred, not pending).** Per
`decisions/release-scope-reduction-2026-09-16.md` §3: the launch kinds are closed to
`physical` + `power_up` by a live CHECK constraint, so no kind-domain migration is
required for this release. Revive only for post-launch expansion.
**Depends on:** T101, T100.
**Objective:** one reviewable, ordered, postchecked SQL package the owner can apply.
**Contents:** step order; each step's SQL; each step's postcheck reading the live object;
each step's rollback or no-rollback note; the full apply-order narrative; a forward-repair
procedure if a step half-applies.
**Step 1 is standalone:** extend the kind domain only. Nothing else in the same step.
**Step 2:** add the nullable `fulfilment_overrides` JSONB column (name to be confirmed
against live naming conventions in T101 output). Default NULL so all 12 existing rows
resolve exactly as today.
**Hard constraints:** forward-only; additive; nullable/defaulted; no existing row rewritten;
no grant widened; no RLS relaxed.
**Postcheck examples required:** enumerate the kind domain's allowed values; confirm the
new column exists and is nullable; confirm `select count(*) from products` is still 12 and
`product_kind` distribution is still physical=9, power_up=3.
**Owner gate:** OG-101. **NO EXECUTION BY ANY AGENT.**
**Acceptance:** an owner can apply it without asking a question.
**Proof:** the package file, plus a dry review note stating it was NOT executed.

## T104 [P1] Decide the slug mutability policy

**Depends on:** T102.
**Objective:** editing a title must never silently break a live link or a channel feed.
**Investigation:** is slug currently editable; is it referenced by
`sitemap-products[.]xml.ts`, the three feed builders, `_tabs.product.$slug.tsx`, and any
external channel already ingesting the 33 feed items.
**Decision required (pick one, record why):** immutable after first publish, OR mutable
with a recorded redirect.
**Acceptance:** the decision is written into the spec's clarifications, and the Phase 3
form honours it.

## T105 [P1] Storage bucket audit for media and digital assets

**Converge status 2026-09-17: POST_LAUNCH (deferred, not pending).** Per
`decisions/release-scope-reduction-2026-09-16.md` §3: only digital-download fulfilment
needs the private bucket, and that fulfilment type is deferred. Remains OWNER_GATED
if/when revived.
**Objective:** digital fulfilment must not depend on a public bucket (FR-130).
**Known live fact:** at least one product video is served from a PUBLIC path
(`store-assets/products-video/...`) and another from `ilwirsports.app` directly. Public
serving is acceptable for marketing media; it is forbidden for paid digital assets.
**Deliverable:** bucket inventory with public/private state, the chosen private bucket for
digital assets, and the required policy.
**Owner gate:** OG-102 - bucket creation/policy is an owner action.
**Acceptance:** a named private bucket and policy the owner can apply.

---

# Phase 1 - Capability model

## T110 [P0] Server-side capability resolver

**Depends on:** T103 authored (not applied).
**Objective:** one place answers "what must happen for this product".
**Owning file:** new `src/lib/product-capabilities.ts` (server-importable, no client secret).
**Contract:** `resolveProductCapabilities(kind, overrides)` returning the six atoms of
data-model 3.2. It MUST throw or return an explicit `indeterminate` for a `policy` atom
that the product has not stated - it may never guess.
**Unit tests:** one case per kind; each `policy` atom unstated -> indeterminate; each
override respected; NULL overrides for all 5 kinds produce the default table exactly;
an unknown kind string -> explicit error, never a silent default.
**Negative control:** a test asserting a `digital_download` never resolves
`requires_shipping: true`.
**Acceptance:** `tsc` clean, all cases green.
**What NOT to modify:** no pricing logic, no quote code.

## T111 [P0] Catalogue, feed and JSON-LD handling for the new kinds

**Depends on:** T110, T102 (Q7 answer).
**Owning files:** the three feed routes `api.public.store-feed.google[.]xml.ts`,
`.meta[.]csv.ts`, `.tiktok[.]csv.ts`; `sitemap-products[.]xml.ts`; the public catalogue
projection identified in T102.
**Requirement:** every kind is handled explicitly. A kind ineligible for a channel is
SKIPPED WITH A STATED REASON surfaced in `feed_preview_diff`, never silently dropped and
never emitted with invented shipping or availability data.
**Data authority:** existing catalogue projection. No new projection path.
**Tests:** a fixture product per kind through each builder; assert included-or-skipped plus
reason; assert JSON-LD validity via `validate_product_jsonld`.
**Acceptance:** feed item count stays 33 for the current 12 products (SC-108).
**Proof:** `feed_preview_diff` output before and after.

## T112 [P0] Backward-compatibility regression gate

**Depends on:** T110, T111.
**Objective:** prove the 12 existing products and 4 live products are untouched.
**Assertions:** 12 products; distribution physical=9, power_up=3; 4 published/live;
8 archived; 0 draft; 33 feed variants included, 0 skipped; 9 paid orders unchanged;
gross still 461505 cents; the 4 live PDPs render with identical media resolution.
**Reuse:** `npm run verify:public-catalogue`, `npm run qa:commerce:precheck`.
**Acceptance:** SC-108. Any drift blocks Phase 2.
**Proof:** connector read + script output, both committed.

## T113 [P1] [P] Security regression for the new surface area

**Depends on:** T103 authored.
**Requirement:** extend `src/test/rls-regression.test.ts` and
`src/test/security-regression.test.ts` with: anon cannot read entitlements or digital
assets; authenticated cannot read another user's entitlement; no new column grant to
`anon`/`authenticated` on `products`; the digital bucket is not public.
**Reuse:** `npm run test:rls-regression`, `npm run audit:rls-mapping`.
**Acceptance:** all new negatives fail closed.
**Parallel-safe:** yes - test files only.

---

# Phase 2 - PDP media gallery

## T120 [P0] Media data model + admin media manager

**Depends on:** T100, T105.
**Objective:** the owner can upload several images and one video, order them, set a cover,
and write alt text.
**Owning files:** the media surface identified in T102 under `admin.store.products/`;
new server functions for upload/reorder/delete.
**Requirements:** exactly one cover; contiguous unique positions after reorder; alt text
captured per image; upload progress and failure states; delete confirmation; no orphan
storage objects.
**Backward compatibility:** `thumb_url`, `video_url`, `primary_media`, `spin_frames` remain
the fallback when a product has no media rows.
**Migration:** authored into the T103 package if a new table is needed (T100 decides).
**Tests:** reorder invariants; single-cover invariant; failed upload rolls back cleanly.
**Acceptance:** owner adds >=3 images + 1 video through the UI with no SQL.

## T121 [P0] Extract and build the gallery component

**Depends on:** T120.
**Objective:** professional product media on the PDP.
**Owning files:** new `src/components/store/ProductMediaGallery.tsx`; minimal wiring edit in
`src/components/store/ProductDetail.tsx`.
**Explicit constraint:** `ProductDetail.tsx` is 110293 bytes. Extract the gallery ONLY.
No unrelated refactor in this change.
**Reuse, do not replace:** `ProductVideo.tsx`, `ProductSpinViewer.tsx`, and the existing
`embla-carousel-react` dependency if the codebase already uses it for rails.
**UI behaviour:** thumbnail rail; thumbnail click/tap; prev/next controls; mobile swipe;
desktop click; arrow keys when the gallery has focus; visible active index/count.
**Boundary behaviour:** CLAMP at first and last (one choice, applied consistently). Prev at
index 0 and next at last are disabled, not silently inert.
**Loading:** reserved aspect-ratio box per item from stored width/height; progressive load;
ZERO layout shift.
**Error:** failed image renders a defined fallback tile, never a broken-image icon or a
collapsed box.
**Gestures:** horizontal swipe must not capture vertical page scroll; no nested
horizontal-scroll trap.
**Single-image degradation:** rail and arrows hide; index/count hides; nothing breaks.
**Video-only product:** must work - `ilwir-obsidian-energy` is live with
`primary_media: "video"`.
**A11y:** rail is a labelled list; active thumb has `aria-current`; controls have labels;
focus visible; >=44px targets; `aria-live` on index changes.
**RTL/dark/reduced-motion:** arrow direction inverts in RTL; no motion on reduced-motion.
**Tests:** component tests for every behaviour above, plus a first/last clamp test and a
single-image test.
**Acceptance:** SC-102 at component level; browser half is T160.

## T122 [P1] Variant-media synchronisation

**Depends on:** T121, T100 (Q3).
**Requirement:** selecting a variant that has its own media moves the gallery to it;
selecting a variant with no media KEEPS the current selection rather than resetting to 0.
**Negative test:** variant without media does not blank the gallery.
**Acceptance:** FR-112.

## T123 [P2] [P] Optional lightbox

**Depends on:** T121.
**Condition:** build ONLY if it improves the current design. If it does not, close this task
as DECLINED with the reason - do not build it for completeness.
**If built:** Escape dismisses; focus trapped while open; focus returns to the trigger;
no background scroll; reduced-motion safe.

## T124 [P1] CLS and media performance proof

**Depends on:** T121.
**Requirement:** measured cumulative layout shift of 0 on the PDP across the six widths;
images served at sensible sizes; no render-blocking media.
**Proof:** measurement output per width, labelled with the tool used.
**Owner gate:** OG-104.

## T125 [P1] [P] Media readiness rules in the publish gate

**Depends on:** T120.
**Requirement:** publish is blocked when an image lacks alt text, when no cover is set, or
when a `digital_download` product has no asset. Reuse `admin_diagnose_product` and the
existing `publish_product_with_confirmation` two-step pattern - do not invent a second
publish path.
**Acceptance:** contributes to SC-109.

---

# Phase 3 - Merchant product admin

## T130 [P0] Capability-conditional product form

**Depends on:** T102, T110.
**Objective:** the owner sees only fields that apply.
**Requirement:** field visibility is driven by `resolveProductCapabilities`, not by a
hand-written switch per screen. Shipping/weight/dimensions/physical inventory MUST be
absent for a purely digital product; digital-asset fields MUST be absent when there is no
digital capability.
**Build only the MISSING fields from T102's matrix.**
**Validation:** `zod` + `react-hook-form` as already used in the repo; server-side
revalidation of everything (client validation is never authority).
**Tests:** one field-presence assertion per kind (5 kinds) - this is SC-103.
**Acceptance:** SC-103.

## T131 [P0] Lifecycle actions

**Depends on:** T102, T130.
**Requirement:** create, save draft, edit, preview, publish, unpublish, archive, duplicate,
delete-where-safe, restore-where-safe. Reuse existing `save_product_draft`,
`restore_product_draft`, `draft_edit_product_fields`, `publish_product_with_confirmation`,
and the `draft_of`/`version_id` versioning columns.
**Safety rules:** a product with orders may not be hard-deleted - archive instead;
duplicate never copies the slug; changing kind on a product that has orders is BLOCKED with
an explanation (spec edge case).
**Double-submit:** every action guards re-entry.
**Audit:** every mutation writes to the existing store audit trail (FR-105) - no second
audit system.
**Tests:** each action; each safety refusal; audit row asserted per action.

## T132 [P0] Preview parity

**Depends on:** T130, T121.
**Requirement:** `admin.store.preview.product.$slug` renders a draft exactly as the public
PDP will, including the new gallery. A divergence between preview and published output is a
defect.
**Acceptance:** contributes to SC-101.

## T133 [P1] [P] Readiness checklist surface

**Depends on:** T125, T111.
**Requirement:** pass/warn/fail list covering storefront requirements and per-channel feed
eligibility with reasons, shown before publish. Reuse `admin_diagnose_product` and
`feed_preview_diff`.
**Acceptance:** SC-109 - fail blocks publish; warnings are explicit.

## T134 [P1] [P] Member pricing and promo interaction

**Depends on:** T130.
**Requirement:** the form sets member-pricing POLICY only. It must not compute or store a
second price. All resolution stays in the existing quote authority (FR-161).
**Negative test:** no code path prices a product outside `calculateCommerceQuote()`.

## T135 [P1] [P] SEO fields and slug policy enforcement

**Depends on:** T104, T130.
**Requirement:** SEO title/description managed; slug behaviour follows T104's decision;
sitemap and feeds stay consistent.

## T136 [P2] [P] Admin list ergonomics

**Depends on:** T131.
**Requirement:** filter by kind and status, search, bulk publish/unpublish/archive with
confirmation and a per-row result (no silent partial success).

---

# Phase 4 - Fulfilment rails

## T140 [P0] Digital asset storage and admin attachment

**Depends on:** T105, T103.
**Requirement:** assets live in the PRIVATE bucket from T105; versioned on replace, never
mutated in place; checksum and size recorded; admin can attach, replace and preview.
**Hard fail:** a public bucket for paid assets (FR-130).
**Owner gate:** OG-102.

## T141 [P0] Entitlement creation on durable payment truth only

**Depends on:** T103, T140.
**Objective:** a paid digital entitlement exists only when the server says paid.
**Owning boundary:** the existing paid transition in the order state machine.
**FORBIDDEN:** creating an entitlement from an iframe state, a return URL, a client call,
or `checkout.success.tsx`.
**Do NOT modify** the HitPay webhook route's verification logic - hook into the committed
paid result only.
**Idempotency:** a unique constraint guarantees a replayed webhook yields exactly one
entitlement.
**Tests:** paid -> one entitlement; replayed webhook -> still one; forged/mismatched
webhook -> zero; client attempt -> denied.
**Acceptance:** SC-104. **External gate:** OG-105 for the sandbox half.

## T142 [P0] Authorized download endpoint

**Depends on:** T141.
**Requirement:** a server function verifies the caller owns a live entitlement, then mints a
SHORT-LIVED signed URL. No permanent public URL is ever returned.
**Enforce:** download count limit; expiry; revocation.
**Audit:** every attempt, allowed or denied, with actor and reason.
**Negative tests:** signed-out; wrong user; expired entitlement; exceeded limit; revoked;
expired signed URL replayed.
**Acceptance:** SC-105.

## T143 [P1] Customer access surfaces

**Depends on:** T142.
**Requirement:** download reachable from `orders.tsx` order history and from the receipt
email; admin can resend access manually.
**States:** available, expired, limit reached, revoked - each with honest copy and no dead
button.
**Email:** reuse the existing enqueue -> provider -> retry -> DLQ pipeline. QA must never
mass-email real users.
**Acceptance:** FR-134.

## T144 [P1] [P] No shipping for digital

**Depends on:** T110.
**Requirement:** a digital-only cart never requests an address and never enters shipping
calculation. Mixed carts (physical + digital) still ship the physical portion only.
**Negative test:** digital-only checkout shows no shipping step and no shipping cost.
**Acceptance:** FR-135.

## T145 [P1] External-link product

**Depends on:** T110, T130.
**Requirement:** validated https-only destination (no javascript/data URIs, length bound);
CTA label; optional instructions; reveal policy `always` / `after_payment` / `after_claim`.
Rendered with `rel="noopener noreferrer"`. Admin preview without publishing.
**FORBIDDEN:** fabricating a local paid order to make the CTA look successful (FR-144).
**Decision to honour:** no server-side redirect endpoint in v1 (plan decision 6).
**Tests:** each reveal policy; rejected URL schemes; no fabricated order after purchase.
**Acceptance:** SC-107.

## T150 [P0] Free-claim rail

**Depends on:** T103, T110.
**Objective:** a free product is claimed with zero payment-provider involvement.
**Owning file:** a new dedicated server function. It MUST NOT construct a payment intent.
**FORBIDDEN:** MYR 0 through HitPay (FR-150).
**Authority:** price and eligibility resolved server-side; a client-supplied price or
eligibility claim is ignored (FR-151).
**Idempotency:** idempotency key + unique constraint; a concurrent double-submit yields one
claim.
**Inventory:** a finite free physical item decrements in the same transaction, or the claim
fails closed.
**Per-user limit:** enforced server-side when configured.
**Tests:** zero HitPay calls asserted by provider-call spy or request log; concurrent
double-submit -> one entitlement; inventory of 1 with two claimers -> one success, one
honest refusal; over-limit -> refused with a clear reason.
**Acceptance:** SC-106. **Owner gate:** OG-103 for the abuse policy.

## T151 [P1] [P] Free-claim receipt, history and admin visibility

**Depends on:** T150.
**Requirement:** success receipt; entry in order/claim history; admin list of claims;
analytics event. A free physical claim still collects shipping; a free digital claim
fulfils through T142.
**Acceptance:** FR-154, FR-155.

## T152 [P1] [P] Mixed-capability product proof

**Depends on:** T110, T141, T144.
**Requirement:** prove a physical item with a bonus digital asset works: it ships AND grants
the asset, from one order, without contradicting its primary kind.
**Acceptance:** FR-122.

---

# Phase 5 - Verification

## T160 [P0] Six-width browser matrix for store surfaces

**Depends on:** Phases 2-4.
**Widths:** 320, 360, 375, 390, 430, 768, plus desktop.
**Surfaces:** store home, catalog, search, filter, categories, PDP (all 5 kinds), gallery,
variants, availability, wishlist, cart, promo, shipping, quote, guest checkout, member
checkout, pending, failed, success, orders, admin orders, admin product form (all 5 kinds),
admin media manager, admin preview.
**Per surface assert:** light/dark, LTR/RTL, reduced motion, keyboard path, >=44px targets,
safe areas, bottom nav intact, sticky controls clear, zero horizontal overflow, exactly one
`<main>`, back behaviour, refresh, deep link, offline/retry, slow response, double click,
no indefinite skeleton, no raw backend error.
**Reuse:** `npm run e2e:store-personas` (env `./.qa/store-personas.env`) and the existing
six-width harness.
**Playwright caveat:** if it cannot launch, use CDP and LABEL the evidence as CDP.
**Acceptance:** SC-102 and the store half of 012 FR-014. **External gate:** OG-104.

## T161 [P0] Trust sweep

**Depends on:** Phases 2-4.
**Requirement:** grep + DOM sweep for fake stock, fake success, fake premium claims,
unimplemented perks presented as working, dead buttons, and raw backend error strings
across every new admin and PDP surface. Anything unbuilt reads COMING SOON or is hidden.
**Acceptance:** SC-110.

## T162 [P1] [P] Security and negative suite consolidation

**Depends on:** T113, T142, T150.
**Requirement:** one runnable suite covering every negative in Phase 4 plus the RLS
negatives from T113. Reuse `npm run audit:secdef`, `audit:db-access`, `verify:data-access`.
**Acceptance:** all negatives fail closed; no test asserts a permissive outcome.

## T163 [P2] [P] Analytics and telemetry

**Depends on:** T150, T142, T145.
**Requirement:** events for product published, media added, digital download issued and
denied, external destination revealed, free claim granted and refused - each with a reason
code. No PII in event payloads.

---

# Phase 6 - Report

## T199 [P0] Honest completion report

**Depends on:** all above.
**Format:** VERIFIED (action + exact command + output) / FAILED / BLOCKED / NOT DONE
(mandatory, unsoftened) / NEXT SAFE ACTION.
**Requirements:** separate source-level passes from live and browser proof; name OG-101
through OG-107 wherever a proof is gated; state explicitly which UNVERIFIED items from
Phase 0 were resolved and which remain; never report CDP measurement as Playwright.
**Acceptance:** no claim lacks a named evidence class.

---

## Summary

| | |
|---|---|
| Tasks | 33 (T100-T105, T110-T113, T120-T125, T130-T136, T140-T145, T150-T152, T160-T163, T199) |
| P0 | 16 (T100, T101, T102, T103, T110, T111, T112, T120, T121, T130, T131, T132, T140, T141, T142, T150, T160, T161, T199 - see per-task labels) |
| P1 | 14 |
| P2 | 4 |
| Parallel `[P]` | 12 (T113, T123, T125, T133, T134, T135, T136, T144, T151, T152, T162, T163) |
| Phases | 7 (0-6) |
| Strict order | Phase 0 blocking -> Phase 1 -> {2, 3, 4 interleaved where `[P]`} -> Phase 5 -> Phase 6 |
| Owner gates | OG-101 SQL, OG-102 buckets, OG-103 abuse policy, OG-106 live money |
| External gates | OG-104 browser, OG-105 HitPay sandbox, OG-107 schema discovery |

### Parallel packets

- **Packet A (Phase 0, mostly parallel reads):** T100, T101, T102, T105 can run
  concurrently; T103 and T104 depend on them.
- **Packet B (tests, file-disjoint):** T113, T162.
- **Packet C (admin polish, file-disjoint):** T133, T134, T135, T136.
- **Packet D (fulfilment edges, file-disjoint):** T144, T151, T152, T163.
