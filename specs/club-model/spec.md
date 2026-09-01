# Club Model — Build Specification

**Status:** SPECIFIED. This document is a UI/product contract, not a claim that every distinction is already enforced in the database.

**Scope:** club classification, discovery/detail CTA behaviour, visible tabs, and payment disclosure.

**Source-grounding:**
- `clubs.listing_kind`: `community` or `directory` (historic `NULL` is treated as directory by the shipped read helpers).
- `clubs.join_policy`: `open`, `request`, or `closed`.
- `club_join_requests` plus `approve_club_join_request(...)`.
- `club_membership_plans`, `club_memberships`, `club_rankings`.

Anything outside that set is marked **NOT BUILT**. This spec does not imply a new column, migration, fee, entitlement, verification flag, or payment destination.

**Amendment 2026-09-01 — connected-platform carve-out (resolves conflict X2).**
The rule above still stands for this document: nothing in the club model, on its own,
implies an unrelated migration, payment, entitlement, or verification flag. It is a
UI/product contract and it does not authorise schema work by implication.

It does **not** bar `specs/001-connected-competition-platform/spec.md` from introducing
documented fields and migrations where that specification requires them for:

- club-to-team relationships;
- optional club membership products;
- payment recipient disclosure;
- competition representation;
- audit and approval workflows.

Where the two specifications overlap on those five subjects,
`specs/001-connected-competition-platform/spec.md` is **authoritative**. Every other
rule in this document — in particular the hub/directory paid-door suppression and the
prohibition on unsourced renewal, refund, payout, and platform-fee claims — remains in
force and is not weakened by that carve-out. A disclosure still requires a stored
source: the carve-out permits creating that source, it does not permit displaying a
claim without one.

---

## 1. Non-negotiable model rules

1. A directory row is not a community club merely because it has an `owner_id` from historical seeding. The UI must never present that seed ownership as a real club owner/captain relationship.
2. `listing_kind='community'` is the only currently stored signal for a club that a user actually creates and runs. New club creation defaults to community.
3. `join_policy` controls admission only:
   - `open` = immediate free membership,
   - `request` = request/approve flow,
   - `closed` = no admission.
4. A membership plan is an optional commercial layer. It must never silently rewrite a free-admission promise.
5. A displayed price is a high-trust promise. Only the **Paid Organizer Club** presentation may display one; every other presentation must suppress plan price and payment entry points.
6. `club_rankings` is a real per-club competitive surface. It is not proof of a paid plan, verification, ownership legitimacy, or staff authority.

---

## 2. Stored data versus derived presentation

| Concept | Stored signal | Current truth | Build interpretation |
|---|---|---|---|
| Community Club | `listing_kind='community'` | Built | A real member-led club surface. |
| Directory Hub | `listing_kind='directory'` or legacy `NULL` | Built | Indexable/discovery hub row. Do not show seed owner as staff. |
| Public Hub | No separate enum/column | **NOT BUILT as a distinct stored type** | A public, free-join presentation of a directory hub. It cannot be independently selected, created, or queried until a future discriminator exists. |
| Paid Organizer Club | No separate enum/column | **NOT BUILT as a distinct stored type** | A derived community presentation only when an active, positive-priced plan is present and required disclosures are available. |
| Join policy | `open | request | closed` | Built | Governs the admission CTA, not club classification. |
| Join request | `club_join_requests` + approve RPC | Built | Used only for `join_policy='request'`. |
| Paid plan | `club_membership_plans` | Built | Carries name, description, `fee_cents`, currency, period, active state. |
| Membership lifecycle | `club_memberships` | Built | `pending_payment | active | expired | cancelled`; records period dates and payment reference/method. |
| Club standing | `club_rankings` | Built | Crew ranking: points, wins, losses, MVP count. |

### Important implementation consequence

“Public Hub” and “Directory Hub” are currently two **presentations of the same persisted directory class**, not two queryable database types. The UI agent must not invent `club_type`, `hub_verified`, `official_owner`, `public_hub`, or a new filter value.

---

## 3. Four presentation contracts

### 3.1 Public Hub

**Purpose:** a free, public meeting place for players to discover, join, share, organise around, and use as a lightweight community surface.

**Persisted basis:** directory-class row (`listing_kind != 'community'`). No separate public-hub discriminator exists.

**Who may create it:** **NOT BUILT.** There is no independent public-hub creation flow. New user-created clubs default to `community`.

**Admission:** always free. The primary detail CTA is `Join free` when not already a member and admission is open. A hub must not display a paid membership door even if stray plan rows exist.

**Tabs that appear:**
- Overview
- Sessions
- Rankings
- About

**Conditional tabs:**
- Crew only when real member rows are available for display.
- Competitions only when real linked competitions exist.

**Must NEVER appear:**
- a paid price, payment sheet, “View membership”, checkout CTA, receipt request, or paid-plan comparison;
- an owner/captain/admin badge derived solely from historical seed ownership;
- a claim that the hub is verified, official, sponsored, or operated by ILWIR unless a separate, real source is later introduced;
- a fabricated plan, fee, organiser payout, or platform-fee statement.

**Current implementation note:** the shipped detail surface already suppresses the paid door for non-community rows and uses `Join free`; the type split itself is still derived, not persisted.

---

### 3.2 Community Club

**Purpose:** a real member-led club that a player creates and runs.

**Persisted basis:** `listing_kind='community'`.

**Who may create it:** an authenticated player through the existing club-creation flow, subject to the existing membership-tier club allowance. The free-tier allowance is one community club. Do not claim any additional role, verification, club-size, city, or sport prerequisite unless it is separately implemented.

**Admission:**
- `open`: free immediate membership;
- `request`: user submits `club_join_requests`; club owner/admin approves through `approve_club_join_request(...)`;
- `closed`: no new admission.

**Exact primary CTA:** see the CTA state table. In the free/no-active-paid-plan case, the open CTA is `Join free`.

**Tabs that appear:**
- Overview
- Crew
- Sessions
- Competitions
- Rankings
- Announcements
- About

Tabs with no real data may remain hidden using the existing visibility convention **for viewers who cannot create in them**. For an owner/admin the surface stays visible at zero — see `specs/club-page-rebuild/spec.md` §9.1 and Constitution v1.1.0 Principle IX, which supersede the blanket form of this sentence. Club owner/admin also has the existing management route; `Manage club` is an owner/admin control, not a member tab (renamed from `Manage console` on 2026-09-01 per `club-page-rebuild` §9.2).

**Must NEVER appear:**
- a price or payment CTA before a valid paid-plan disclosure is available;
- a claim that a free community membership is paid merely because the owner has created a plan;
- directory-hub framing (“public hub”, seed-owner claims) for a community row;
- automatic renewal, refund, payout, or platform-fee claims that have no stored/published source.

---

### 3.3 Paid Organizer Club

**Purpose:** the only presentation allowed to commercialise a club membership, with a clear, reviewable disclosure before a payer begins any payment action.

**Persisted basis:** there is no dedicated `club_type='paid_organizer'` value. The only available basis is:
- `listing_kind='community'`, and
- an active `club_membership_plans` row with `fee_cents > 0`.

This is a **derived UI state**, not a separately enforced database type.

**Who may create it:** a real community club owner/admin may create, update, or delete plans through the existing plan permissions. A directory/public hub must never be presented as paid, even though the current plan table itself has no `listing_kind` constraint. That database-level prohibition is **NOT BUILT**.

**Admission:** do not replace the plain club-admission rules. `join_policy` still controls whether ordinary community membership is open, requested, or closed. A paid membership is an optional commercial layer unless and until product/backend policy explicitly makes it a gate.

**Exact primary CTA:** `View membership` when a valid positive-priced active plan is available and the viewer is not already a member. The detail must show the disclosure checklist before any payment collection UI.

**Tabs that appear:**
- Overview
- Crew
- Sessions
- Competitions
- Rankings
- Announcements
- About

**Plan surface:** show the plan/disclosure inside About until a dedicated public Membership tab is built.

**NOT BUILT:** a separate public `Membership` tab, a paid-organizer type field, a plan-to-admission requirement flag, platform-fee configuration, payout recipient record, refund-policy record, or renewal configuration.

**Must NEVER appear:**
- a price on a hub/directory row;
- a promise that payment alone grants immediate club access when the membership remains `pending_payment`;
- “subscription”, “renews automatically”, “refundable”, “ILWIR fee”, “organizer receives funds”, or comparable financial language unless its disclosure source exists;
- a fake `RM` default. Currency must come from the actual plan row.

---

### 3.4 Directory Hub

**Purpose:** a SEO/discovery page for a known club/hub. It remains indexable and reachable without being represented as a user-created community club.

**Persisted basis:** `listing_kind != 'community'`; current values are `directory` plus legacy `NULL` treated as directory.

**Who may create it:** **NOT BUILT.** The repository has historic seeded directory rows but no user-facing directory-hub creation workflow.

**Exact CTA:** `Join free` for an eligible non-member on the shipped directory-hub flow. If the product later decides that an SEO-only row must not be joinable, that is a new policy and must not be inferred from `listing_kind` alone.

**Tabs that appear:**
- Overview
- Sessions
- Rankings
- About

**Must NEVER appear:**
- price, membership plan, payment modal, `View membership`, receipt or checkout CTA;
- fake club owner/captain/admin identity generated from the seed row;
- management, fee-plan, private membership-review, or owner-only controls;
- a claim that the page is a separately verified/official club type.

---

## 4. CTA state table

This table governs the primary CTA on the club detail surface. Use these labels verbatim.

| Priority | Preconditions | Exact primary button label | Action | Must not do |
|---:|---|---|---|---|
| 1 | Viewer is already a club member | `Enter club room` | Navigate to the member room | Do not show Join or a paid door as the primary action. |
| 2 | Viewer is not a member; `join_policy='closed'` or recruiting is false | `Closed` | Disabled; explain “Not recruiting right now” | Do not open join request or payment UI. |
| 3 | Viewer is not a member and has a pending join request | `Requested` | Disabled; show `Withdraw` as secondary | Do not submit a duplicate request. |
| 4 | Community row has a valid active positive-priced plan and disclosure is complete | `View membership` | Open plan/disclosure review surface | Do not claim payment guarantees immediate access. |
| 5 | Viewer is not a member; `join_policy='request'` | `Request to join` | Open request composer; submit to `club_join_requests` | Do not insert a direct club member row. |
| 6 | Viewer is not a member; eligible free-admission path | `Join free` | Join the club | Do not show payment UI. |

### Card/list CTA labels

The current list card is a navigation control, not the mutation itself:
- directory/public hub: `Join free`;
- request-only community club: `Request to join`;
- all other community listings: `Explore club`.

The detail CTA table remains authoritative for the actual mutation.

---

## 5. Payment-disclosure checklist

A Paid Organizer Club must pass every applicable check below before its public price/payment UI is enabled. If a requirement is not built, show neither the price nor a payment CTA; use a neutral unavailable state for the organiser until data/product support exists.

| Disclosure | Current data/source | UI requirement | Build status |
|---|---|---|---|
| What the fee buys | Plan `name` and optional `description` | Render plan name/description verbatim; do not invent benefits | Built only as free text; structured entitlement list is **NOT BUILT** |
| Price | `fee_cents` + `currency` | Render exact stored amount/currency | Built |
| Billing period | `period`: `one_time`, `monthly`, `yearly` | Render exact period | Built |
| Renewal terms | No renewal field or renewal job on club plans/memberships | Do not state auto-renew or manual renewal | **NOT BUILT** |
| Cancellation terms | User can cancel a pending membership row; no active-membership cancellation policy field is stored | Do not promise active cancellation terms | Pending cancellation is built; active cancellation policy is **NOT BUILT** |
| Refund policy | No refund-policy column/source in the listed club tables | Do not state “refundable”, “non-refundable”, or a timeframe | **NOT BUILT** |
| Who receives the money | No recipient/payout account column in the listed club plan/membership schema | Do not claim that the club owner, organiser, or ILWIR receives funds | **NOT BUILT as a displayable disclosure** |
| ILWIR platform fee | No platform-fee field in the listed club plan/membership schema | Do not state a percentage, zero-fee claim, or allocation | **NOT BUILT** |
| Payment state | `club_memberships.status`, `payment_ref`, `payment_method`, approval fields | Show pending/active/expired/cancelled honestly; access only after actual active state | Built |

### Payment safety rules

1. Price is permitted only for the derived Paid Organizer Club presentation.
2. `fee_cents=0` is not a paid price. It must not manufacture a commercial CTA.
3. `pending_payment` is not active membership.
4. No UI copy may infer a payment destination from `payment_ref` or `payment_method`.
5. The database does not currently prevent plans on directory rows. The UI suppression in this spec is mandatory, but a database guard is a future hardening item.

---

## 6. Ranking contract

`club_rankings` may support the Rankings tab with:
- points,
- wins,
- losses,
- MVP count.

Do not display an invented league table, payment rank, official ranking, payout leaderboard, or verification level. If there are no rows, render an honest empty state such as “No matches played yet.”

---

## 7. Acceptance criteria for the UI implementation

- AC1: A directory/public-hub row never exposes a paid membership entry point, plan price, or fake owner/staff badge.
- AC2: A community club follows `open`, `request`, and `closed` admission semantics exactly.
- AC3: Request flow does not bypass `club_join_requests`; pending state prevents duplicate request CTA.
- AC4: Paid price visibility requires community classification, a positive active plan, and all available disclosure content.
- AC5: Missing renewal/refund/recipient/platform-fee sources do not become marketing claims.
- AC6: The exact detail labels are `Enter club room`, `Closed`, `Requested`, `View membership`, `Request to join`, and `Join free`.
- AC7: Rankings only use real `club_rankings` fields.
- AC8: The UI does not introduce a new club-type enum, verification state, owner model, fee allocation, or payment-destination field without a separately approved schema/product change.

---

## 8. Explicit future decisions (not implementation assumptions)

1. Should Public Hub become its own persisted type, distinct from Directory Hub?
2. Should Paid Organizer Club become a persisted type or remain a derived community-plus-plan presentation?
3. Are paid plans optional supporter memberships, or should a club be allowed to gate ordinary membership behind an active plan?
4. What approved disclosure source will define renewal, active cancellation, refunds, money recipient, and ILWIR platform fee?
5. Should directory rows be database-blocked from receiving `club_membership_plans`?
