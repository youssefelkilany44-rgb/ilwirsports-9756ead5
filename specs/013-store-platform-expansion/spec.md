# Spec 013 — Store Platform Expansion

**Created:** 2026-09-16 · **Phase A compiler:** Notion frontier planning pass
**Status:** specification only. Nothing here is implemented. No production SQL, no live
money, no publish.
**Relationship to other specs:** 006 owns store commerce operations, 011 owns the store
cutover, 012 owns the release remainder. **This spec owns only the additive platform
expansion.** Where a behaviour already exists, 006/011/012 stay authoritative and this
spec references them.

> **This is not a Shopify dependency and not a commerce-kernel rewrite.**
> "Shopify-like" here means exactly one thing: *a merchant can create and manage a broad
> range of products through a coherent admin experience without a code change per product.*
> Shopify is a **product-management benchmark**, never a schema to copy.

---

## 1. Measured starting truth (2026-09-16)

| Fact | Value | Class | Evidence |
|---|---|---|---|
| `main` HEAD | `e7a3a1d6037071f64653e96e591d6833c814c40b` | CURRENT_GITHUB | `list_commits` |
| Products total | 12 | LIVE_CONNECTOR | `admin_store_overview` |
| Published / live | 4 | LIVE_CONNECTOR | same |
| Draft / archived | 0 / 8 | LIVE_CONNECTOR | same |
| `product_kind` values in use | `physical` = 9, `power_up` = 3 | **LIVE_OBJECT** | `admin_select products`, 12/12 rows |
| Orders / paid | 59 / 9 | LIVE_OBJECT | `admin_select orders` |
| Gross | 461505 cents MYR | LIVE_CONNECTOR | `admin_store_overview` |
| Feed items included / skipped | 33 variants / 0 products | LIVE_CONNECTOR | same |
| Active offers / boosts | 0 / 1 | LIVE_CONNECTOR | same |

### 1.1 The finding that sets this spec's priority

Of the **4 live products, 3 are `power_up`** and exactly **one is `physical`**
(`ilwir-obsidian-energy`, `preorder: true`, `primary_media: "video"`). The other 8
`physical` products are `archived` with `catalog_visible: false`.

**The live storefront is therefore almost entirely virtual goods.** Merchant product
administration is not a convenience feature — it is the only path back to a real physical
catalogue, and it is the top business priority of this spec.

### 1.2 Existing `products` columns (discovered, not assumed)

`admin_list_tables` returns `schema_read_failed`, so the schema was discovered with
`admin_select products columns:"*" limit 1`. The live row exposes:

`id` · `slug` · `title` · `description` · `price_cents` · `currency` · `club_id` ·
`is_active` · `created_at` · `updated_at` · `status` · `publish_at` · `archived_at` ·
`preorder` · `drop_at` · `sort` · `collection_id` · `version_id` · `draft_of` ·
`spin_frames` · `metadata` · `early_access_until` · `upsell_product_id` · `video_url` ·
`video_poster_url` · `unlock_level` · `faq` · `pillars` · `primary_media` ·
`video_aspect` · `video_width` · `video_height` · `compare_at_price_cents` ·
`product_kind` · `catalog_visible` · `thumb_url`

**This list is the only trustworthy column inventory in this document.** It is one row's
keys, so it proves columns *exist*; it does not prove types, nullability, defaults,
constraints, enums, or the absence of other columns. **T101 must confirm all of that
against live `information_schema` before any migration is authored.**

**Already present and must be reused, not duplicated:** `compare_at_price_cents`,
`preorder`, `publish_at`, `drop_at`, `early_access_until`, `catalog_visible`, `status`,
`is_active`, `archived_at`, `draft_of`/`version_id` (versioning), `faq`, `pillars`,
`metadata`, `collection_id`, `upsell_product_id`, `unlock_level`, `sort`.

### 1.3 Existing media reality — the gallery deficiency, precisely

The live `products` row carries exactly **one** image-ish field (`thumb_url`), **one**
video (`video_url` + `video_poster_url` + `video_aspect`/`width`/`height`), a
`spin_frames` field, and `primary_media` to choose between them.

**There is no ordered multi-image collection on the product row.** Whether a separate
media/images table exists is **UNVERIFIED**: `search_code` for `product_images` returned
`total_count: 0` with `incomplete_results: true`, which is *not* proof of absence, and
`admin_list_tables` is broken. T100 must resolve this before any media work.

Source-side, `src/components/store/` contains `ProductDetail.tsx` at **110293 bytes**,
plus `ProductVideo.tsx` (8917) and `ProductSpinViewer.tsx` (3687). A 110 KB PDP component
is a maintainability risk that this spec records but does **not** mandate rewriting;
T112 extracts only the gallery.

## 2. Scope

### 2.1 In scope

| # | Area |
|---|---|
| A | Merchant product admin: full create → draft → edit → preview → publish → unpublish → archive → duplicate → delete/restore lifecycle |
| B | PDP media gallery: multiple images, optional video, thumbnail rail, swipe/click/keyboard, variant sync |
| C | Additive product capability model extending `product_kind` beyond `physical`/`power_up` |
| D | `digital_download` fulfilment with entitlement + authorized download |
| E | `external_link` fulfilment |
| F | `free_claim` rail that never touches HitPay |
| G | Admin visibility, audit and analytics for all of the above |

### 2.2 Out of scope — explicit non-goals

- **No rewrite of the commerce kernel.** The quote → payment attempt → webhook → order
  state machine → restock RPC chain is preserved exactly.
- **No change to HitPay integration, webhook verification, or payment truth.**
- **No new pricing formula.** `calculateCommerceQuote()` stays the single authority
  (constitution Principle II).
- **No RLS relaxation.** No column grant is widened.
- **No changes to the 9 existing paid orders or any historical order data.**
- No live real-money cutover (OG-5), no Lovable publish (OG-4), no production SQL (OG-1).
- No generic `service` product kind. It may be **designed** later only if a real use case
  appears; adding it speculatively is forbidden by §3 D-3.
- No Shopify API integration, no Shopify schema import.
- No re-plan of Specs 001–012.

### 2.3 Backward compatibility — mandatory

Every existing `physical` and `power_up` product MUST behave identically after this work,
with **zero data migration required for them to keep working**. Any new column is
nullable or defaulted such that the 12 existing rows remain valid and the 4 live products
render unchanged. The 33 included feed items must not change count or content except
where a product is deliberately edited.

## 3. Architecture decision — kind + capabilities + fulfilment policy

**Decision D-1: keep `product_kind` as the primary discriminator; add explicit fulfilment
capabilities alongside it. Do NOT replace `product_kind` with pure capability flags.**

*Rationale.* `product_kind` already exists, is already populated on all 12 live rows, and
is almost certainly already switched on in feed projection, catalogue and checkout code.
Replacing it is a migration of live commerce data for no user-visible gain — exactly the
"duplicate architecture" the constitution forbids. But `product_kind` alone cannot express
"physical item that also grants a digital bonus", which §10F requires. So:

- `product_kind` answers **"what is this, primarily?"** — drives admin form shape, PDP
  layout, feed eligibility, catalogue filtering.
- A **fulfilment policy** answers **"what must happen after payment truth says paid?"** —
  drives entitlement creation, shipping requirement, download issuance, link reveal.
- Fulfilment is modelled as a **set**, not a single value, so one product can require
  shipping *and* grant a digital asset.

**Decision D-2: fulfilment capability is derived, not free-typed.** A product's default
capability set is derived from its `product_kind`; an explicit override is stored only
when it differs. This keeps the 12 existing rows correct with no backfill and makes the
common case unrepresentable-wrong.

**Decision D-3: no speculative kinds.** The kinds specified are exactly:
`physical` (exists), `power_up` (exists), `digital_download`, `external_link`,
`free_claim`. Nothing else. `service` is explicitly deferred.

**Decision D-4: `free_claim` is a fulfilment/pricing *policy*, and is also accepted as a
`product_kind` value for the catalogue-facing case.** A free physical item must still
ship; a free digital item must still fulfil digitally. Therefore "free" cannot be only a
kind — it must be a price/eligibility policy that composes with the other kinds. T103
resolves the exact representation against the live schema and records it in
[`data-model.md`](data-model.md).

## 4. User scenarios

**US1 — The owner puts a real product on the storefront without an engineer (P0).**
As the owner I open product admin, create a product, fill only the fields that apply to
its kind, add several images and a video, preview it exactly as a shopper will see it,
and publish it. It appears in the catalogue and, if eligible, in the channel feeds.
*Acceptance:* no code change, no SQL, no engineer involved; the published PDP matches the
preview; feed inclusion/skip reason is shown before publishing.

**US2 — A shopper browses product media like a mature store (P0).**
As a shopper I see several photos, swipe on mobile, click thumbnails or arrows on desktop,
use arrow keys, always know which image I'm on, and the media changes when I pick a
variant that has its own image. Nothing jumps or reflows.
*Acceptance:* no layout shift, no gesture conflict with page scroll, no nested
horizontal-scroll trap, correct clamp/wrap at first and last image.

**US3 — A customer buys a downloadable product and gets it safely (P1).**
As a customer I pay for a digital product and receive access from my order history and my
receipt. The link is authorized to me, time-limited, and not a permanent public file URL.
*Acceptance:* entitlement exists only after durable webhook payment truth; an
unauthenticated or wrong-user request is denied; no shipping is requested.

**US4 — A customer gets access to an external destination (P2).**
As a customer I buy or claim a product whose value is access to a URL, and the
destination becomes visible only when my access is real.
*Acceptance:* destination validated and safe-rendered; no fake local paid order invented
purely to make the CTA look successful.

**US5 — A user claims a free product without a payment provider (P1).**
As a user I claim a free item, once, and get a durable record and receipt without any
HitPay attempt.
*Acceptance:* zero payment-provider calls; a repeated claim is idempotent; per-user limit
and finite inventory both respected server-side.

**US6 — The owner sees the truth about a product before publishing (P1).**
As the owner I see a pass/warn/fail readiness checklist covering storefront and feed
requirements, and I cannot publish a product that would lie to a shopper.
*Acceptance:* publish is blocked on fail; warnings are explicit; the existing
`admin_diagnose_product` / `publish_product_with_confirmation` two-step confirmation
behaviour is reused, not replaced.

## 5. Functional requirements

### Product administration
- **FR-101** A merchant admin surface supports the full lifecycle: create, save draft,
  edit, preview, publish, unpublish, archive, duplicate, and delete/restore where safe.
  Destructive and publishing actions reuse the existing confirmation-tool pattern.
- **FR-102** The admin form manages, where applicable to the product's capabilities:
  title, slug/handle, short description, rich description, status, product kind, category/
  collection, tags, brand, media, cover media, media ordering, alt text, variants,
  options, size, colour, SKU, GTIN, MPN, price, compare-at price, member pricing policy,
  inventory, inventory policy, availability, pre-order, shipping requirement, weight/
  dimensions where relevant, tax behaviour, SEO title, SEO description, visibility,
  scheduled release, digital assets, external destination, CTA label, free-claim policy,
  and fulfilment behaviour.
- **FR-103** Fields render **conditionally by product capability**. Shipping, weight,
  dimensions and physical inventory MUST NOT appear for a purely digital product.
  Digital-asset fields MUST NOT appear for a product with no digital capability.
- **FR-104** Slug/handle changes never break existing links: either the slug is immutable
  after first publish, or a redirect is recorded. T104 decides on evidence and records it.
- **FR-105** Every admin mutation is audited with actor, timestamp and before/after,
  extending the existing store audit trail rather than creating a second one.

### PDP media
- **FR-110** A product supports an **ordered** collection of images plus an optional
  video, with per-item alt text and a designated cover.
- **FR-111** The PDP gallery provides: thumbnail rail, thumbnail tap/click, next/previous
  controls, mobile swipe, desktop click, keyboard arrow navigation when the gallery has
  focus, and a visible active index/count.
- **FR-112** Gallery media synchronises with variant selection when a variant has its own
  media; otherwise it keeps the current selection rather than resetting.
- **FR-113** Media loads progressively with reserved aspect-ratio boxes so there is **zero
  layout shift**; a failed image renders a defined fallback, never a broken-image icon or
  a collapsed box.
- **FR-114** Gallery gestures do not conflict with vertical page scrolling and create no
  nested horizontal-scroll trap. Behaviour at the first and last item is explicitly
  defined (clamp or wrap — one choice, applied consistently, recorded in the plan).
- **FR-115** A lightbox/fullscreen view is added only if it improves the current design;
  if added it is keyboard-dismissable, focus-trapped and returns focus to the trigger.

### Capability model
- **FR-120** `product_kind` is extended additively to include `digital_download`,
  `external_link` and `free_claim` alongside the existing `physical` and `power_up`.
  Existing values and rows are untouched.
- **FR-121** A fulfilment policy determines, per product: whether shipping is required,
  whether payment is required, whether a digital asset is granted, whether an external
  destination is revealed, and whether inventory is decremented.
- **FR-122** A product may hold more than one fulfilment capability (for example physical
  shipping plus a digital bonus asset) without contradicting its primary kind.
- **FR-123** Catalogue projection, channel feeds and JSON-LD handle every new kind
  explicitly. A kind that must not appear in a channel feed is **skipped with a stated
  reason**, never silently dropped and never emitted with invented shipping data.

### Digital download
- **FR-130** A digital product references a stored asset. The asset is **never** exposed
  as a permanent public raw file URL as the fulfilment mechanism.
- **FR-131** A payment-required digital entitlement is created **only** after durable
  server/webhook payment truth reports paid. Neither an iframe state, nor a return URL,
  nor optimistic client state may create an entitlement.
- **FR-132** Download access is served by an authorized endpoint that verifies the caller
  owns the entitlement, and issues time-limited/signed access where the architecture
  supports it.
- **FR-133** Download limits, revocation and asset replacement rules are defined and
  enforced server-side; every download attempt (allowed or denied) is audited.
- **FR-134** The customer reaches their download from order history and from the receipt;
  an admin can resend access manually.
- **FR-135** A digital product never requests shipping and never enters shipping cost
  calculation.

### External link
- **FR-140** An external-link product stores a validated destination URL, a display CTA
  label, and optional instructions.
- **FR-141** Whether payment is required, and the exact moment the destination becomes
  visible, are explicit per-product policy — not implied by the kind.
- **FR-142** Where payment is required, destination visibility is gated on the same
  durable entitlement rule as FR-131.
- **FR-143** Outbound links render with safe `target`/`rel` handling. Admin can preview
  the destination without publishing.
- **FR-144** No local paid order is fabricated merely to make an external CTA appear
  successful. A local order exists only where the product's policy genuinely calls for one.

### Free claim
- **FR-150** A free product is claimed through an explicit free-claim rail. A MYR 0
  HitPay payment attempt is **forbidden**.
- **FR-151** Price and eligibility are authoritative **server-side**; a client-supplied
  price or eligibility claim is never trusted.
- **FR-152** A claim produces durable claim/order/entitlement truth and is **idempotent** —
  a repeated or concurrent claim yields one entitlement, not two.
- **FR-153** Finite inventory is respected for a free physical item; a configured
  per-user limit is enforced.
- **FR-154** A free physical item may still require shipping; a free digital item fulfils
  digitally.
- **FR-155** The claimer receives a success receipt and history entry. Claims are visible
  to admin and counted in analytics, with an abuse/fraud boundary defined.

### Integrity
- **FR-160** No unbuilt capability is ever presented as working. Anything not implemented
  reads COMING SOON or is hidden (constitution Principle V).
- **FR-161** No new pricing path is introduced; all money still flows through the single
  existing quote authority.
- **FR-162** Existing physical and power_up products, the 9 paid orders, and the 33 feed
  items are unaffected except by deliberate edit.

## 6. Success criteria

- **SC-101** The owner creates, previews and publishes a new physical product with ≥3
  images and 1 video entirely through the admin UI, with no code change and no SQL.
  It then renders correctly on the live PDP.
- **SC-102** The gallery passes the full interaction matrix at 320/360/375/390/430/768 and
  desktop: thumbnail, arrows, swipe, keyboard, index/count, variant sync, first/last
  boundary, failed-image fallback — with **zero** measured layout shift.
- **SC-103** Each of the 5 kinds renders an admin form containing **only** its applicable
  fields. Proven by 5 screenshots plus a field-presence assertion per kind.
- **SC-104** A paid digital purchase creates an entitlement only via the webhook path;
  a replayed webhook creates exactly one entitlement; a forged webhook creates none.
- **SC-105** A download request by a non-entitled user, a signed-out user, and an expired
  link are each denied, and each denial is audited.
- **SC-106** A free claim completes with **zero** HitPay API calls (proven by request log
  or provider-call assertion), is idempotent under a concurrent double-submit, and
  respects a finite inventory of 1.
- **SC-107** An external-link product reveals its destination only under its stated
  policy, and no fabricated paid order exists afterwards.
- **SC-108** All 12 pre-existing products load and behave identically before and after;
  the 4 live products render unchanged; feed count stays 33 absent deliberate edits.
- **SC-109** A publish attempt on a product failing readiness is blocked with named
  reasons; a passing product publishes through the existing two-step confirmation.
- **SC-110** A trust sweep finds zero fake stock, fake success, fake premium claims, or
  raw backend errors across every new admin and PDP surface.
- **SC-111** Every FR maps to ≥1 task with named proof; [`analysis.md`](analysis.md)
  reports clean before implementation begins.

## 7. Edge cases

- Publishing a digital product with no asset attached; an external-link product with no
  destination; a free-claim product with a non-zero price.
- A product whose kind is changed after it has orders — must be blocked or migrated
  deliberately, never silently reinterpreted.
- Variant with no own media while the gallery sits on a variant-specific image.
- Single-image product: rail, arrows and index must degrade, not break.
- Video-only product (`primary_media: "video"`, as `ilwir-obsidian-energy` already is).
- Concurrent free claims for the last unit of inventory.
- Webhook arriving before the order row is visible; arriving twice; arriving with a
  mismatched amount.
- Digital asset replaced after customers already hold entitlements.
- Slug changed after the product is indexed or in a live feed.
- Member price plus promo plus a free-claim eligibility on the same product.
- Offline mid-claim and mid-download; recovery must not double-grant.
- RTL and dark mode on the gallery and on every conditional admin form.

## 8. Clarifications resolved from evidence

| Question | Resolution | Evidence |
|---|---|---|
| Replace `product_kind` with capability flags? | **No.** Keep it as primary discriminator, add fulfilment capabilities alongside. | `product_kind` populated on 12/12 live rows |
| Does a multi-image gallery already exist? | **Not on the product row.** Only `thumb_url`, one video, `spin_frames`, `primary_media`. A separate table is UNVERIFIED — T100 must check. | `admin_select products columns:"*"` |
| Rebuild checkout/HitPay for new kinds? | **No.** Reuse the kernel; add fulfilment behaviour after payment truth. | 9 paid orders live |
| Is the storefront mostly physical? | **No** — 3 of 4 live products are `power_up`. Raises admin priority. | `admin_select products` |
| Add a `service` kind? | **Deferred.** No evidence of a use case; D-3 forbids speculative kinds. | — |
| Is Spec Kit present? | **Yes.** `.specify/feature.json`, `specs/SPEC-REGISTRY.md`, specs 001–012. **Do not run `specify init`.** | repo read |
| Is `.specify/extensions.yml` present? | **No.** `.specify/` contains only `feature.json` and `memory/`. | `get_file_contents .specify` |

## 9. Owner and external gates

- **OG-101 (OWNER_GATED)** All production SQL for new columns/tables/policies is applied
  by the owner, in a named order, each step with a postcheck and a stated rollback.
  No agent applies it. Phase A authors none of it as executable.
- **OG-102 (OWNER_GATED)** Storage bucket configuration and access policy for digital
  assets. Buckets must not be made public to satisfy FR-130.
- **OG-103 (OWNER_GATED)** Approval of the free-claim abuse policy (per-user limits,
  eligibility) before any free product goes live.
- **OG-104 (EXTERNAL_GATED)** Browser proof for SC-101/102/103 — no browser in this
  environment.
- **OG-105 (EXTERNAL_GATED)** HitPay sandbox credentials for SC-104 (inherits 012 OG-2).
- **OG-106 (OWNER_GATED)** Live real-money remains forbidden (inherits 012 OG-5).
- **OG-107 (EXTERNAL_GATED)** ILWIR connector `admin_list_tables` returns
  `schema_read_failed`. Until schema discovery works or the owner supplies a schema dump,
  §1.2's column list is one-row-derived and T101 cannot be closed from this environment.

## 10. Assumptions

- The commerce quote authority, order state machine, HitPay webhook verification and
  restock RPC exist and work; this spec consumes them and never reimplements them.
- The existing store admin surfaces under `src/routes/admin.store.*` (products, preview,
  audit-trail, health, pdp-check, jsonld-check, feed-diff, versions, import) are the
  extension point. **T102 must inventory what they already do before anything new is
  built** — there are 20+ such routes and duplicating one is a defect.
- Existing MCP confirmation tools (`admin_diagnose_product`,
  `publish_product_with_confirmation`, `draft_edit_product_fields`, `save_product_draft`,
  `restore_product_draft`, `list_product_audit_events`) are reused for admin mutations
  rather than replaced.
- Live product data is real customer-facing data. Probes stay read-only and never print
  PII, secrets, or payment values.

## 11. Files requested from the owner

Phase A could not read these; they were named in the bootstrap prompt but not attached or
not reachable:

1. `fable-5.1-intelligence-superpowers/SKILL.md` — named in the prompt, **not attached**.
   Not invented here.
2. `SKILLS_INDEX.md` — named in the prompt, **not attached**. The relevant skills could
   not be selected; `skills-external.zip` was attached but is 252 MB and was not expanded
   in this environment.
3. `AGENT_BUS.md` — attached at 565 KB; **not read** in this pass. Session-log content is
   asynchronous and superseded by the live probes above, but the implementation model
   should read its tail for the latest CHECK-OUT before starting.
4. A live schema dump (or a fix for `admin_list_tables`) to close OG-107 and T101.
5. The owner's session-loading screenshots, for the 012 Phase 8 T080 evidence file.
