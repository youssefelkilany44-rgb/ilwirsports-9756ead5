# Spec 014 — Final Public Release Closure

## Current amendment - 2026-09-26 Store first

The owner's two-model contract and resolved manufacturing decisions are in
[store-first-spec.md](store-first-spec.md). It supersedes older model ownership
and work priority, not completed repairs or existing requirements. Phase A is
planning only; Phase B starts after the owner's manual model switch. See
[store-first-handoff.md](store-first-handoff.md). Historical baseline below.

**Status:** Phase A (planning) complete · **Authored:** 2026-09-20 · **Author lane:** Notion release-control planner (not the implementer)
**Base SHA:** `3f47df11d168c800292787479edecda80e35fa2b` (main, merge of PR #8 "Merge final Store + HitPay release convergence", 2026-09-20T12:03:08Z, +3486 / −196)
**Planning branch:** `speckit/014-final-public-release-closure`
**Implementer:** OpenCode · **Independent acceptance:** AntiGravity · **Release control plane:** Notion

---

## 0. What this spec is, and what it is not

This is a **release-closure** spec. It closes the remaining distance between a large,
already-shipping production application and a public launch that the owner can defend.

**It is not** a redesign, a re-architecture, or a re-specification of Specs 001–013. Those
specs keep their subjects. 014 owns exactly three things:

1. the **reconciled remainder** of their unchecked task debt (see `reconciliation.md`),
2. the **launch-blocking gap set** measured at `3f47df11`,
3. the **founder decisions** that were previously implicit, contradicted, or wrong.

Every requirement below either closes a measured gap or locks a decision. Nothing below
re-states a requirement that another spec already owns and already proved.

### 0.1 Evidence classes used throughout

| Class | Meaning |
|---|---|
| `SOURCE` | Read in the repository at a named SHA. Compiles/behaves is **not** implied. |
| `TESTED_LOCAL` | A named test command was run and its output recorded. |
| `LIVE_DB` | Read from the production database through a read-only connector. |
| `DEPLOYED_BROWSER` | Observed in a real browser against the deployed build, with the deployed SHA recorded. |
| `PROVIDER_VERIFIED` | Confirmed in the third-party provider's own dashboard, logs, or delivery receipt. |

**A claim may never be promoted a class without new evidence.** `CODE_READY` never becomes
`VERIFIED` because a test file exists. Registration is not delivery. A push is not a deploy.
A green source read is not a runtime proof.

---

## 1. Measured current truth (the baseline this spec is written against)

### 1.1 Repository

| Fact | Value | Class |
|---|---|---|
| main | `3f47df11d168c800292787479edecda80e35fa2b` | SOURCE |
| PR #8 | merged into main; premium PDP gallery, GA4 funnel, capability + entitlement seams, type-surface guard | SOURCE |
| PR #9 | **open, draft**, head `910e13a245cc7d00f7e50b8b15bec772a1a54d02`, base = current main | SOURCE |
| PR #1 | **open, stale** — base `b0228b4ccc8783850d535ca007089af59c9b10d4`, created 2026-09-11 | SOURCE |
| Landed in PR #8 | `src/components/store/ProductGallery.tsx` (+490), `src/lib/product-capabilities.ts` (+86), `src/lib/entitlements.ts` (+142), `src/lib/commerce-events.ts` (+54/−3), `e2e/pdp-gallery.spec.ts` (+88), `.claude/skills/hitpay/**`, `.claude/skills/ilwir-product-media-standard/SKILL.md`, `skills-lock.json` | SOURCE |

### 1.2 Production database

| Fact | Value | Class |
|---|---|---|
| Migration `20260919120000_membership_canonical_recurring_binding.sql` | **APPLIED** | LIVE_DB |
| Proof of application | `membership_provider_subscriptions` now answers `permission denied for table`, where before the migration it answered `Could not find the table ... in the schema cache`. The table exists **and** carries no raw read grant. | LIVE_DB |
| Consequence | PR #9's stated premise — "no raw `service_role` table grants on the ledger" — is **independently confirmed**, not merely asserted. | LIVE_DB |
| `support_threads` | 4 rows, all `status = open`, oldest 2026-06-15, newest 2026-09-09 | LIVE_DB |
| Catalogue | 12 products · 4 published · 8 archived · 60 orders · gross MYR 4,704.05 | LIVE_DB |
| Flagship | ILWIR Obsidian Energy `fcab8016-5601-4470-92fe-851983087dfb`, published, `preorder = true`, all 32 variants `stock = 0`, `reserved = 0` | LIVE_DB |
| House Jersey — Obsidian | archived `2026-09-18T23:42:08Z`, `catalog_visible = false` | LIVE_DB |
| `refund_requests` | 0 rows | LIVE_DB |

### 1.3 What is NOT known, and must not be asserted

- **The deployed SHA is unreadable from this plane.** No task may state a `live` claim
  without first recording `GET /version.json`.
- **GitHub Actions CI was dead repo-wide as of 2026-09-19**: probed run `35465370901`
  reported `UBUNTU.total_ms = 0` with a 404 log archive, and Typecheck runs 231–260 were
  all `failure` in 3–12s. **No SHA in this repository has CI-green evidence.** Re-probe
  before reading any red check as a defect (task `T-014-001`).
- **No HitPay sandbox credential is present in this plane.** Every provider claim is open.
- **Gmail / transactional-provider connectors are not connected.** Email evidence to date
  is database-side only.

---

## 2. Founder decisions — LOCKED

These are decisions, not proposals. An implementer may not reopen them; an implementer who
finds one technically impossible must stop and report, never silently substitute.

### FD-1 — Store flagship

**ILWIR Obsidian Energy is the flagship.** House Jersey — Obsidian is archived and stays
archived. No agent may re-promote it. Historic products and orders are **never** deleted to
simplify the catalogue; archival is the only permitted removal.

**Zero stock is not a launch blocker.** The flagship is a preorder product (`preorder = true`)
and must read honestly as such. Fabricating inventory to make a surface look healthy is a
defect of the highest severity.

### FD-2 — Product media

All four Obsidian Energy showcase images (`signal-jersey.png`, `match-kit.png`,
`complete-player-system.png`, `system-accessories.png`) plus `home-kit-film.mp4` remain
visible and discoverable in the PDP gallery. Source assets are **immutable** — derivatives
are produced beside them, never over them.

The gallery experience is specified in FR-210..FR-219 and enforced by the **existing**
`.claude/skills/ilwir-product-media-standard` skill, which is **extended, never duplicated**.

### FD-3 — Product platform

Adding a product must be a **data** change, not a commerce rebuild. The capability model must
be able to express: physical+finite+one-time · physical+preorder+one-time · physical+unlimited ·
digital-download+paid · digital-download+free · account-entitlement+paid ·
account-entitlement+free · membership/subscription · event access · bundle · power-up.

**Assessment of the landed seams (evidence class SOURCE, read at `3f47df11`):**
`src/lib/product-capabilities.ts` and `src/lib/entitlements.ts` are **architecturally correct
and must not be replaced.** `resolveProductCapabilities` already prefers future capability
columns and falls back to byte-identical legacy derivation, and `issuableVia` already forbids
routing a native digital entitlement through HitPay. They are **incomplete**, not wrong — the
exact deltas are FR-220..FR-223. Replacing them is a defect.

### FD-4 — Gumroad-like digital experience

Studied as **architecture inspiration only**. Free products, paid digital downloads, product
versions, per-version files, secure entitlement, an account Library/Purchases surface, safe
guest download recovery, no public permanent raw storage URLs, download authorization,
revocation on refund, and a test-purchase path are all **desired**.

**None of it may block the physical Store launch.** It is sequenced P1/P2 and is explicitly
not in the P0 wave.

### FD-5 — Import system

The canonical future import architecture is **adapter-based**: MANUAL · JSON · CSV ·
ALIEXPRESS (permitted official API or compliant adapter) · SHOPEE (same) · future adapters.

Every adapter produces **one normalized admin draft**. Every imported field carries `value`,
`source`/provenance, `confidence` where relevant, and `needs_review`. An import may **never**
auto-publish, invent stock, invent GTIN, invent a brand claim, invent shipping, charge
immediately, or silently overwrite a live product. Admin review precedes publication, always.

The importer is **P1**, not P0. `specs/one-link-product-importer` retains ownership of the
subject; 014 owns only the adapter contract and the provenance invariant.

### FD-6 — Support is chat-first (OWNER CORRECTION)

**Store and customer support is NOT primarily email.** This corrects the direction taken in
PR #8, which pointed the PDP FAQ support affordance at the public `/contact` email page
(recorded in `HANDOFF.md` as "DEF-04 fixed: PDP FAQ → public /contact link (i18n x7)").

The app already has `support_threads`, `support_messages`, `SupportChat`, ILWIR Support, and
an Admin Support Inbox. The Store/PDP support CTA opens **ILWIR Support chat**:

- **Authenticated:** open or create that user's support thread, carrying product/order context.
- **Guest:** preserve product/order context **through** sign-in and return the user to support chat.
- Public `/contact` **remains** for legal, safety, partnership and fallback use. It is not removed.

Notification fan-out on customer message and on admin reply is specified in FR-230..FR-236 and
in `contracts/support-chat-notification.md`.

**AI may triage and suggest. AI may never invent payment, refund, order, delivery or
membership state.** Those come from authoritative DB/provider records or are not stated.

### FD-7 — Admin Store is an operating console

Every surface listed by the owner is audited field-by-field before launch (FR-240..FR-242).
Manual product creation must be straightforward. Building a **second** store admin area is
forbidden; there are already 20+ `admin.store.*` routes.

### FD-8 — Money truth and provider gates

HitPay does **not** go live because source compiles. The sandbox acceptance matrix
(FR-224..FR-226, twenty named cases) must be green on a deployed build first. Google Ads,
Meta and TikTok feeds/pixels are **never** the source of money truth. Ad spend stays off.

---

## 3. Scope

### 3.1 In scope

- The reconciled remainder of task debt from Specs 001–013 and the parked directories.
- The PDP media gallery gap set against Baymard/Shopify-grounded criteria.
- Chat-first support, including admin notification fan-out.
- HitPay sandbox acceptance and the deployed-build proof ladder.
- Admin store console audit and manual product creation.
- Order operations, customer and admin, server-authoritative and audited.
- GA4 authoritative purchase/refund measurement.
- FCM and email **delivery** proof, separated from registration and enqueue.
- Seven-tab critical-journey acceptance.
- CI restoration as a **gate**, since no automated evidence can exist without it.

### 3.2 Out of scope (explicitly)

- Rewriting the commerce kernel, the HitPay webhook, the order state machine, RLS, or
  `restock_order_items`. These are untouchable boundaries (see `plan.md` §3).
- Any production SQL execution, main merge, Lovable Publish, HitPay live enablement, force
  push, or secret handling by an agent.
- AdSense expansion, auto-generated articles, advanced SEO/AEO/GEO automation, growth
  experimentation. All P2/post-launch.
- Native Android/iOS store submission. Readiness is tracked; submission is not in this spec.

---

## 4. Functional requirements

### 4.1 Release integrity (FR-201..FR-205)

- **FR-201** The repository must be able to produce automated evidence. A CI run that
  completes with zero billable time and an empty log archive is a **dead runner**, not a test
  failure, and must never be reported as either a pass or a defect.
- **FR-202** PR #9 is not complete until the combined membership command proves **42/42**,
  plus `typecheck` exit 0, plus `build` exit 0, reported with the exact head SHA. Its own
  latest commit claims 38/38; the owner's bar is 42/42. The delta must be closed or the
  discrepancy explained with evidence, not narrated away.
- **FR-203** Every `live` claim names the deployed SHA read from `GET /version.json` at the
  time of the claim. A claim whose deployed SHA is unknown reads `SHA: UNKNOWN`.
- **FR-204** Stale branches and PRs must not sit open pretending to be work in flight. PR #1
  is either rebased onto current main or closed with a reason.
- **FR-205** No agent applies production SQL, merges to main, publishes Lovable, enables
  HitPay live, force-pushes, or handles owner secrets.

### 4.2 PDP media (FR-210..FR-219)

Grounded in Baymard product-page research (image-gallery UX, zoom sufficiency, thumbnail
signposting, ≥3 thumbnails) and mainstream Shopify gallery behaviour. See `research.md` §3.

- **FR-210** A high-resolution **still** image is the discoverable hero. A product whose
  `primary_media` is `video` must still present a still hero; **video never locks the hero.**
- **FR-211** Thumbnails expose **all** media. Hidden or truncated thumbnails are signposted
  with a count, never silently clipped (Baymard: truncated galleries are a measured defect).
- **FR-212** Horizontal swipe with snap on touch; thumbnail rail on desktop; **arrows on
  desktop layouts where the rail does not already make navigation obvious**; a visible
  index/count on every layout.
- **FR-213** Images and video live in **one media model** with one ordering, one cover, and
  one index. A video frame occupies a position in the same sequence as images.
- **FR-214** Tap opens fullscreen. Pinch zoom, double-tap zoom, and pan-while-zoomed all work.
  Navigation is available only when unzoomed; panning only when zoomed.
- **FR-215** Keyboard left/right navigate; Escape and browser back close fullscreen; focus is
  trapped while open and returns to the trigger on close.
- **FR-216** `prefers-reduced-motion` is respected — no transform animation, no auto-advance.
- **FR-217** Adjacent frames preload; non-hero frames lazy-load; **cumulative layout shift is
  zero** at every width because each frame reserves its aspect box.
- **FR-218** Zoom loads a **genuinely higher-resolution asset**. Where no higher-resolution
  source exists, the viewer still opens and must not pretend detail that is not there
  (Baymard: low-resolution zoom is worse than no zoom). A responsive delivery ladder
  (AVIF/WebP at 320·480·640·960·1280·1600·2048) is generated at authoring/import time — the
  rehost pipeline does **not** transcode, and no task may claim it does.
- **FR-219** Selecting a package focuses that package's media where such media exists;
  selecting a package with no distinct media **keeps the current frame** and must never blank
  or reset the gallery. Every image carries correct alt text; publish is blocked without it.

### 4.3 Product platform (FR-220..FR-223)

- **FR-220** `resolveProductCapabilities` is extended, not replaced, to express the eleven
  combinations in FD-3. The legacy `physical` / `power_up` derivation stays byte-identical for
  rows that declare no capability columns.
- **FR-221** The capability atoms must include `billing_model` (`free` | `one_time` |
  `subscription`) and `payment_policy` (`external_provider` | `apple_iap` | `google_play` |
  `none`) — both are named in the module's own future-column comment but absent from
  `ProductCapabilityInput` today. `inventory_policy` must express `unlimited`, which the
  legacy derivation cannot represent.
- **FR-222** An unknown or unstated capability resolves to an explicit refusal or
  `indeterminate`. It may never silently default. A `digital_download` may never resolve
  `requires_shipping: true`.
- **FR-223** `entitlements.ts` gains a `digital_download` entitlement kind and a download
  authorization boundary. `issuableVia`'s native-billing policy is preserved exactly.

### 4.4 Money path (FR-224..FR-229)

- **FR-224** HitPay **sandbox** acceptance must prove, each as its own recorded case: create
  checkout · correct amount · correct currency · correct reference · successful sandbox
  payment · real provider webhook received · `pending → paid` transition · receipt · admin
  sale notification · duplicate event harmless · completed/succeeded race resolves once ·
  invalid signature rejected · amount mismatch rejected · currency mismatch rejected ·
  provider-ref mismatch rejected · failed path · pending path · abandoned/recovery path ·
  refund · duplicate refund harmless · **restock exactly once**.
- **FR-225** The webhook's real delivery shape must be observed, not inferred: content type,
  whether a body field named `hmac` exists, and whether a signature header is present. One
  real delivery settles it. A rejected delivery leaves an audit row, never a silent 200.
- **FR-226** `HITPAY_SALT` presence **and match** are verified without ever printing the value.
  A wrong salt fails identically to a missing salt from the customer's side.
- **FR-227** Order state transitions are server-authoritative and audited: paid · packed ·
  shipped · delivered · cancel · refund · partial refund where supported · restock · tracking ·
  packing slip · internal notes · audit history · receipt · linked support thread.
- **FR-228** The customer sees purchase · payment handoff · processing · paid · receipt ·
  order detail · tracking · refund state · support, each truthful and each with an honest
  empty/loading/error state.
- **FR-229** Reservation lifecycle is proven on a real order for all six steps: guest null-owner
  accepted · exact variant reserved · expiry set · retry does not double-reserve · paid
  consumes the hold · cancel/abandon/TTL each release **exactly once**.

### 4.5 Support (FR-230..FR-236)

- **FR-230** The Store/PDP support CTA opens ILWIR Support chat, not the email page.
- **FR-231** An authenticated user's CTA opens or creates their thread through the existing
  `open_or_reuse_support_thread` path. No second thread system is created.
- **FR-232** A guest's product/order context survives sign-in and lands them in support chat.
- **FR-233** On customer message: `support_messages` INSERT → Support Inbox immediately →
  admin unread badge increments → in-app notification → FCM push to eligible admins →
  internal admin email → **deep link to the exact thread**.
- **FR-234** On admin reply: user unread → in-app notification → user push per preferences →
  the link opens the same thread.
- **FR-235** Push and email previews never contain passwords, OTPs, card data, or unnecessary
  sensitive message content. Retries are deduplicated.
- **FR-236** Guided quick actions exist: Order status · Payment issue · Refund question ·
  Sizing · Delivery · Session issue · Account issue · Safety issue · Other. AI may triage or
  suggest; AI may never state payment, refund, order, delivery or membership state that did
  not come from an authoritative record.

### 4.6 Admin store console (FR-240..FR-242)

- **FR-240** Every named surface is audited with a recorded verdict: Today · Products ·
  Collections · Bundles · Power-Ups · Import · Orders · Audit trail · Offers · Homepage ·
  Analytics · Brain · Wishlist · Feed diff · Automation · Preview · Versions · MCP control ·
  MCP audit · Health · Audit · PDP check · JSON-LD · Settings.
- **FR-241** Manual product creation covers title/copy · kind/capabilities · media · variants ·
  size/colour/options · pricing · compare price · inventory/preorder/unlimited ·
  shipping/digital fulfilment · SEO · structured data · collections · status · draft/publish ·
  preview · rollback · feeds — each field marked EXISTS-at-route or MISSING before anything is
  built. Only the MISSING set is built.
- **FR-242** No second admin store area. No second audit system. No second publish path.

### 4.7 Measurement, notification, journeys (FR-243..FR-245)

- **FR-243** All eleven GA4 ecommerce events fire from server-authoritative money.
  `purchase` is deduplicated by transaction/order identity in a way that survives a cleared
  browser and a device change; `refund` references the original `transaction_id`.
  **Measured gap:** all eleven exist in `src/lib/commerce-events.ts` at `3f47df11`, but
  `purchase` dedupes only via an in-memory `Set` plus `sessionStorage`, and every event is
  gated on `getAdsConsent() === "granted"` — so a consent-refusing buyer is currently
  invisible to purchase measurement, and a purchase that never renders `checkout.success` is
  never counted at all.
- **FR-244** FCM and email keep **separate** truth for registration · token freshness · send ·
  delivery · open · deep link · invalid-token cleanup · native Android · native iOS/APNs. A
  stored token is not a delivered push. An enqueued row is not a provider send.
- **FR-245** The seven tabs — HOME · SESSIONS · CHATS · CLUBS · DEEN · STORE · PROFILE — plus
  club create/join, session host/join/check-in, Flex League, Team League, competition
  registration, membership purchase and Deen accuracy, each pass a recorded critical-journey
  walk. P2 polish on unrelated screens does not gate the Store launch.

---

## 5. Success criteria

| ID | Criterion | Required evidence class |
|---|---|---|
| SC-201 | CI executes real steps: a workflow run reports non-zero `total_ms` and a downloadable log archive | TESTED_LOCAL + provider console |
| SC-202 | PR #9 reports 42/42 + typecheck 0 + build 0 at a named head SHA | TESTED_LOCAL |
| SC-203 | Deployed `/version.json` equals the merged main SHA | DEPLOYED_BROWSER |
| SC-204 | All four Obsidian images + the video reachable from the PDP gallery at 320/360/375/390/430 and desktop | DEPLOYED_BROWSER |
| SC-205 | Gallery CLS = 0 at all six widths | DEPLOYED_BROWSER |
| SC-206 | Fullscreen zoom loads a higher-resolution asset than the inline frame, or honestly declares no higher-resolution source | DEPLOYED_BROWSER |
| SC-207 | Keyboard-only user can reach, navigate, open, and close the gallery | DEPLOYED_BROWSER |
| SC-208 | Package selection focuses matching media; a package without media does not blank the gallery | TESTED_LOCAL + DEPLOYED_BROWSER |
| SC-209 | All eleven capability combinations resolve without an invented default | TESTED_LOCAL |
| SC-210 | HitPay sandbox matrix: 21/21 cases recorded | PROVIDER_VERIFIED |
| SC-211 | One sandbox order reaches `paid` by real provider webhook; receipt delivered; admin notified | PROVIDER_VERIFIED |
| SC-212 | Duplicate webhook and duplicate refund each apply exactly once | PROVIDER_VERIFIED |
| SC-213 | Restock occurs exactly once across refund + retry | LIVE_DB |
| SC-214 | Reservation six-step lifecycle proven on one real order | LIVE_DB |
| SC-215 | Store/PDP support CTA opens support chat for member and for guest-through-sign-in | DEPLOYED_BROWSER |
| SC-216 | A customer support message produces inbox row + badge + in-app + admin push + admin email + working deep link | PROVIDER_VERIFIED |
| SC-217 | No push/email preview contains sensitive content; retry produces no duplicate | TESTED_LOCAL |
| SC-218 | Every admin store surface carries a recorded verdict; zero unclassified | SOURCE + DEPLOYED_BROWSER |
| SC-219 | A new product can be created, previewed and published from the admin UI with no SQL | DEPLOYED_BROWSER |
| SC-220 | Admin order walk paid→packed→shipped→delivered writes audit + notifies, and refuses a non-admin from the denied side | DEPLOYED_BROWSER |
| SC-221 | GA4 shows all eleven events; `purchase` is not double-counted on reload, revisit, or second device | PROVIDER_VERIFIED |
| SC-222 | One real device receives a push and the deep link opens the right surface | PROVIDER_VERIFIED |
| SC-223 | One transactional email is confirmed delivered by the provider | PROVIDER_VERIFIED |
| SC-224 | Seven-tab journey walk recorded at one deployed SHA with zero unexplained states | DEPLOYED_BROWSER |

---

## 6. Gates

| Gate | Owner | Blocks |
|---|---|---|
| **OG-201** GitHub Actions runner capacity restored | Owner | SC-201 and every automated-evidence claim |
| **OG-202** HitPay sandbox credentials + dashboard webhook registration | Owner | FR-224..FR-226, SC-210..SC-213 |
| **OG-203** Merge PR #9 after 42/42 | Owner | membership closure |
| **OG-204** Lovable Publish of the merged SHA | Owner | every `DEPLOYED_BROWSER` criterion |
| **OG-205** Production SQL (any) | Owner | support-notification dedupe table, capability columns |
| **OG-206** Private storage bucket + policy for paid digital assets | Owner | FD-4 digital rails |
| **OG-207** Transactional email provider access for delivery proof | Owner | SC-223 |
| **OG-208** Real devices, Android and iOS, for push receipt | Owner | SC-222 |
| **OG-209** HitPay **live** enablement | Owner | forbidden until SC-210..SC-213 green |
| **EG-201** Browser automation capability (Playwright launch is known-broken on the owner machine; CDP fallback must be labelled CDP) | External | every `DEPLOYED_BROWSER` criterion |

---

## 7. Clarifications

Resolved during `/speckit.clarify` on 2026-09-20. No `[NEEDS CLARIFICATION]` markers remain.

1. **Is zero flagship stock a launch blocker?** No. Preorder semantics are correct and must
   read honestly. Owner decision, 2026-09-18, reaffirmed here.
2. **Does PR #8's PDP FAQ → `/contact` change satisfy support?** No. It is the opposite of
   FD-6 and is reclassified as an open defect, not a completed task.
3. **Should `product-capabilities.ts` be replaced to support eleven combinations?** No.
   Extend it. The seam is correct; the atoms are incomplete.
4. **Is the importer a launch blocker?** No. P1. The adapter contract is specified now so the
   later build does not re-litigate architecture.
5. **Is `38/38` in PR #9's commit message sufficient?** No. The owner's bar is 42/42 plus
   typecheck and build. The four-test delta must be closed or explained with evidence.
6. **What counts as CI evidence while runners are dead?** Nothing. Local `TESTED_LOCAL` runs
   by OpenCode are the only automated gate until OG-201 clears.
7. **May the gallery be rebuilt from scratch?** No. `ProductGallery.tsx` landed in PR #8 and
   already implements most of the contract. 014 closes named gaps against it.

---

## 8. Relationship to existing specs

014 **references** and does not restate 001–013. Ownership stays where it is:

- 006 owns store commerce operations; 014 owns only its unclosed runtime proofs.
- 012 owns final release convergence; 014 inherits its open owner-gated halves.
- 013 owns store platform expansion; its Phase 0 questions T100/T102 remain genuinely open.
- `one-link-product-importer` keeps the importer; 014 adds the adapter contract only.
- `store-completion`, `store-launch-readiness`, `store-system-audit`,
  `store-inventory-reservation`, `club-model` are **parked documents, not specs** — per
  `SPEC-REGISTRY.md` §C they are excluded from chain reporting and are not revived here.
- `supabase-env-hotfix` is owner-only and stays open until the owner publishes.

The per-item disposition of every unchecked box is in `reconciliation.md`.
