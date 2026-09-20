# Research — Spec 014

Every section below states what was checked, what was found, and what decision it produced.
No section restates a prior agent's summary as a finding.

---

## 1. Spec Kit — current official flow

Checked github/spec-kit and the published quickstart.

**Findings**

- The production chain is `specify → clarify → plan → checklist → tasks → analyze → implement`,
  and then `implement → converge` repeated until convergence reports *Converged*.
- `checklist` is described as "unit tests for your requirements" — it validates the spec, not
  the code, and it runs **before** the work is broken down.
- `analyze` is **read-only**. It reports conflicts, gaps and ambiguities across `spec.md`,
  `plan.md` and `tasks.md`. If it flags anything, the fix goes into the source artifact and
  `analyze` is re-run. It never edits.
- `implement` reads checklist checkbox state **as a gate** and asks before proceeding when
  items are unchecked. It does not modify checklist files.
- The official guidance for an existing codebase is the *Living Spec* pattern: work on a
  dedicated branch, update `spec.md`, re-run `plan`, re-run `tasks`, run `analyze` before
  implementation resumes, then review code and artifact diffs together.

**Decisions produced**

1. 014 follows the Living Spec pattern, not Flow-Forward. The application already exists and
   must not be retro-designed.
2. Phase A stops at `analyze`. No broad `implement`.
3. `checklists/requirements.md` is authored as a gate OpenCode must read before implementing,
   and OpenCode may not tick items in it on 014's behalf without evidence.
4. Findings in `analyze.md` are given stable ids so the owner or OpenCode can say "fix A3, C1"
   and have that mean something.

---

## 2. Repository truth re-read at `3f47df11`

### 2.1 What PR #8 actually landed

Read from the merge commit's file list, not from `HANDOFF.md` prose:

| File | Change | Consequence for 014 |
|---|---|---|
| `src/components/store/ProductGallery.tsx` | **added, 490 lines** | The premium gallery exists. 013 T121 is superseded, not open |
| `e2e/pdp-gallery.spec.ts` | added, 88 lines | A browser spec exists but has never run green in CI (CI is dead) |
| `src/lib/product-capabilities.ts` | **added, 86 lines** | The capability seam exists |
| `src/lib/entitlements.ts` | **added, 142 lines** | The entitlement seam exists |
| `src/lib/commerce-events.ts` | +54 / −3 | GA4 funnel expanded |
| `src/components/store/ProductDetail.tsx` | +65 / −119 | Gallery extracted out of the 110 KB PDP component |
| `src/integrations/supabase/types.ts` | **+61, no deletions** | The recurring Lovable type-surface regression is repaired at this SHA |
| `.claude/skills/ilwir-product-media-standard/SKILL.md` | added, 79 lines | The media skill to **extend** |
| `.claude/skills/hitpay/**` | added, 1495 lines across 5 files | Official HitPay reference is in-repo |
| `src/routes/admin.orders.$id.tsx` | +21 | Admin order detail touched |
| `skills-lock.json` | added | Skill provenance pinned |

### 2.2 The in-repo skills index (this is the real router input)

`.claude/skills/` contains exactly **seven** skills at `3f47df11`:

`hitpay` · `ilwir-admin-orders` · `ilwir-product-importer` · `ilwir-product-media-standard` ·
`ilwir-session-broadcaster` · `testsprite-onboard` · `testsprite-verify`

**Decision:** `tasks.md` assigns skills from this list by name. Where the owner's environment
has a broader external library (security-review, database-migrations, react-patterns,
UI UX Pro Max, SEO, accessibility, push/notifications, transactional-email), those are named as
*categories* in a second column so the implementer can bind them locally. A task never claims a
skill was used unless it was loaded — `AGENTS.md` Spec Kit Law requires a SKILLS TABLE and
treats an unbacked row as a fabricated claim.

### 2.3 The media skill already encodes the gallery contract

`.claude/skills/ilwir-product-media-standard/SKILL.md` §7 states the contract `ProductGallery`
enforces: swipe · thumbnails as buttons with `aria-pressed`/`aria-current` (never dots-only) ·
counter · video/360 paths preserved · fullscreen viewer · pinch + double-tap zoom (pan only when
zoomed, nav only when unzoomed) · keyboard arrows · Escape/back closes · focus trap + scroll
lock + safe-area · `prefers-reduced-motion` · no CLS.

§0 of the same file is the more important finding: **`rehostImageToStore` rehosts bytes as-is.
It does not crop, resize or transcode.** Responsive derivatives and zoom masters are produced
at authoring/import time. The skill explicitly warns: *never claim the pipeline generates them
automatically.*

**Consequence:** the four Obsidian PNGs are served at whatever resolution they were uploaded
at, with no AVIF/WebP ladder unless siblings were authored. That is the single largest
remaining media gap and it is **not** a component bug.

### 2.4 GA4 — all eleven events exist; the dedupe does not hold

`src/lib/commerce-events.ts` at `3f47df11` exports the full canonical set: `view_item_list`,
`select_item`, `view_item`, `add_to_cart`, `remove_from_cart`, `view_cart`, `begin_checkout`,
`add_shipping_info`, `add_payment_info`, `purchase`, `refund`. `trackRefund` refuses without a
`transaction_id` and carries a comment that it must reference the original.

Two real defects, both read from source:

1. **`purchase` dedupe is client-local.** It uses an in-memory `Set` plus a
   `sessionStorage` key `ilwir.commerce.purchase.<id>`. A cleared session, a second device, or
   a different browser re-emits the same purchase. Deduplication of money events cannot live
   in the buyer's browser.
2. **Every event is gated on `getAdsConsent() === "granted"`.** A buyer who refuses ad consent
   produces **no** `purchase` event. Conversion measurement and consent are being enforced by
   the same switch, so revenue is silently under-counted rather than measured and reported
   under a non-personalised mode.

Both are recorded as FR-243 and tasks `T-014-070`/`T-014-071`.

### 2.5 Support — the infrastructure is real and the CTA points the wrong way

Confirmed present: `support_threads` and `support_messages` tables with RLS (4 policies each
per `reports/rls-restoration-coverage.md`), `src/components/support/SupportChat.tsx` with a
realtime subscription filtered by `thread_id`, `open_or_reuse_support_thread`,
`support_messages_enforce_identity` trigger, `post_order_support_message`, and admin surfacing
via `admin-pulse.functions.ts` (player-authored messages only — staff shells excluded).

Live: 4 threads, all `open`.

**The gap.** `HANDOFF.md` records PR #8 as *"DEF-04 fixed: PDP FAQ → public /contact link
(i18n x7)"*. That is the opposite of founder decision FD-6. It is reclassified in 014 as an
open defect, not a completed task.

**The second gap.** `admin-pulse.functions.ts` is a **30-second poll** that derives events from
stable row ids. It is a dashboard, not a notification. There is no FCM push and no admin email
on a new support message today.

### 2.6 Membership ledger — independent confirmation

Probing `membership_provider_subscriptions` through the read-only connector returned
`permission denied for table`. Before migration `20260919120000` the same probe returned
`Could not find the table 'public.membership_provider_subscriptions' in the schema cache`.

The change in error class is the proof: **the table now exists, and it carries no raw read
grant.** That simultaneously confirms (a) the owner's statement that the migration is applied,
and (b) the premise of PR #9 — that the ledger is correctly locked and the tier-switch path
must reach it through a `SECURITY DEFINER` RPC rather than `supabaseAdmin.from(...).update()`.

PR #9's latest commit `910e13a2` adds 171 lines across two test files plus a `version.json`
stamp and claims **38/38**. The owner's bar is **42/42 + typecheck + build**. The four-test
delta is unexplained and is task `T-014-002`.

---

## 3. Product media — external practice

Sources consulted: Baymard Institute product-page research (image gallery UI, image resolution
and zoom, thumbnail signposting, product-list thumbnail counts) and mainstream Shopify gallery
behaviour including responsive `srcset` guidance.

**Findings that change our acceptance criteria**

1. **Zoom is a convention, not a nicety.** Baymard's benchmark reports 93% of desktop
   e-commerce sites allow zooming some or all product images. A gallery without working zoom
   reads as broken rather than minimal.
2. **A low-resolution zoom is worse than no zoom.** Baymard: 25% of sites lack sufficient
   resolution or zoom level, and opening a grainy enlargement actively damages product
   perception because the thumbnail *invited* the exploration. This is why FR-218 requires
   either a genuinely higher-resolution asset or an honest statement that none exists — and why
   upscaling is forbidden.
3. **Hidden thumbnails must be signposted.** Baymard's guidance is explicit: galleries that
   truncate additional thumbnails without a visible indicator cause users to miss visuals
   entirely. With four images plus a video, ILWIR is exactly in the range where a rail can clip
   on a 320–375px viewport. FR-211.
4. **Three or more thumbnails is the practical floor** for users to form a visual judgement.
   Obsidian Energy has four images plus one video — above the floor, which means the failure
   mode to defend against is *not surfacing them*, not *not having them*.
5. **Responsive sizes are a mobile-conversion issue, not only a performance one.** Shopify's
   own guidance is to serve multiple image sizes via `srcset` so mobile devices do not download
   desktop-sized files. This validates the delivery ladder in the media skill §6 and makes
   generating it a real task rather than a refinement.
6. **Video placement is a known failure area** — Baymard reports a large share of sites embed
   product video wrongly. Combined with FD-2's *video must never lock the hero*, this justifies
   FR-210 as a hard criterion rather than a preference.

**Decision:** extend `.claude/skills/ilwir-product-media-standard` with a §9 acceptance matrix
that binds each of these to a measurable check. Do not create a second media skill.

---

## 4. Gumroad — architecture inspiration only

Studied as a product architecture, not as a thing to clone. The transferable ideas:

| Gumroad idea | ILWIR translation | Sequenced |
|---|---|---|
| A product is a container of versions, each with its own files | `product_versions` beneath the existing product; media and assets attach to a version | P1 |
| Entitlement is the purchase record, not the file | Extend `entitlements.ts` with a `digital_download` kind; the file is never the grant | P1 |
| Downloads are authorised per request, never a permanent public URL | Signed, short-lived URL from a **private** bucket; OG-206 | P1 |
| Buyers have a Library | Account Purchases/Library surface reading entitlements | P1 |
| Guests can recover a receipt safely | Email-scoped, rate-limited, token-based recovery — never enumerable | P1, needs abuse policy |
| Free products are first-class, not MYR 0 checkouts | A free-claim rail that constructs **no** payment intent | P2 |
| Refund revokes access | Revocation on refund is part of the refund state machine, not a separate job | P1 |
| Creators can test-purchase | A staff test-purchase path that is visibly marked and excluded from revenue | P1 |

**Decision:** none of this is P0. FD-4 explicitly forbids it blocking the physical launch. The
value of specifying it now is that the P0 capability work (FR-220..FR-223) is shaped so the P1
work is additive.

---

## 5. Seam assessment — keep or replace

### 5.1 `src/lib/product-capabilities.ts` — **KEEP, EXTEND**

What it does correctly:

- One resolver answers the two questions every `product_kind` switch was asking:
  *does this line need a stock gate?* and *does this order need shipping?*
- Future capability columns **win** when present; the legacy `physical`/`power_up` derivation is
  the fallback, and is byte-identical to the switch it replaced.
- A `null` kind deliberately returns `supported: false` so each caller keeps its own legacy
  null branch instead of being silently unified. That is a careful decision, not an oversight.

What is missing against FD-3's eleven combinations:

| Combination | Resolvable today? | Gap |
|---|---|---|
| physical + finite + one-time | yes | — |
| physical + preorder + one-time | yes | — |
| physical + unlimited | **no** | legacy derivation has no `unlimited`; only `finite` and `preorder` |
| digital-download + paid | partial | `delivery_method` exists in the future block but is not in `ProductCapabilityInput` as a settable atom with a download meaning |
| digital-download + free | **no** | no `billing_model` atom |
| account entitlement + paid | partial | `catalogBypass` approximates it; no explicit entitlement atom |
| account entitlement + free | **no** | no `billing_model` atom |
| membership / subscription | **no** | no `subscription` billing model; membership is a separate rail today |
| event access | **no** | no `event_access` delivery method |
| bundle | **no** | not represented |
| power-up | yes | — |

**Conclusion:** the seam is right, the atom set is short. `billing_model`, `payment_policy`,
`unlimited` inventory, and `event_access`/`bundle` delivery values are the delta. This is
FR-220..FR-222 and task `T-014-030`. Replacing the module would be a defect.

### 5.2 `src/lib/entitlements.ts` — **KEEP, EXTEND**

Correct today: resolves real entitlements from the membership tier RPC and `xp_boosts` rows,
never guesses a source, and `issuableVia` enforces platform billing policy per entitlement kind
— native digital may not route through HitPay, and `NATIVE_BILLING_FLAGS` are both `false` so
no fake purchase path exists.

Missing: a `digital_download` kind, a download authorization boundary, and a Library read.
All P1. `assertIssuableVia` must be preserved exactly as the policy guard.

### 5.3 Boundaries that must not be touched

Carried forward from 013's task preamble and still binding: `calculateCommerceQuote()`,
`src/routes/api.public.webhooks.hitpay.ts`, the order state machine, `restock_order_items` and
its privileges, existing RLS policies, the paid orders, and anything owned by Specs 001–012.

Two reviewed exceptions already landed under explicit owner mandate and stay landed:
pending-only paid compare-and-set in the webhook (`639feb1e`), and physical-only scope for
`restock_order_items` (`8108679c5`). Any further touch of those two needs the same
mandate-plus-proof.

---

## 6. Import architecture (FD-5)

The importer is specified but not built. `specs/one-link-product-importer/spec.md` is 3.5 KB
and stalled after `specify`; `SPEC-REGISTRY.md` §D records it as the one genuine unstarted
feature and sequences it after the store can confirm a paid order — which is exactly where we
still are.

`.claude/skills/ilwir-product-importer` exists, and `admin.store.import.tsx` plus the
`import_product_url_as_draft` / `store_import_marketplace_product` / `store_get_import_status`
tooling remain that spec's property (013 `analysis.md` finding A-3).

**Decision:** 014 specifies only the **adapter contract and provenance invariant** so the later
build does not re-litigate architecture. Every field carries `value`, `source`, `confidence`
where relevant, and `needs_review`; the output is always one normalized admin draft; publish is
always a separate, human, audited step. The contract lives in
`contracts/import-adapter.md`. The build stays P1.

---

## 7. What this research changed in the plan

1. The PDP gallery moved from "to build" to "to close named gaps against" — which removes a
   large block of assumed P0 work and replaces it with measurement.
2. The largest real media gap turned out to be **asset preparation** (resolution ladder, zoom
   masters), not component behaviour.
3. GA4 moved from "verify the events exist" to "the events exist and the dedupe is wrong".
4. Support moved from "wire notifications" to "reverse a recently-landed decision, then wire
   notifications".
5. The capability and entitlement seams moved from "assess whether to replace" to a firm
   **keep and extend**, with an explicit eleven-row gap table.
6. The single highest-leverage item is not code at all: with CI dead, no automated evidence can
   exist for any claim in this programme.
