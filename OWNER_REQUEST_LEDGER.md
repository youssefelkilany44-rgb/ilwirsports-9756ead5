# Owner Request Ledger — ILWIR

Standing record of what the owner has asked for, so no agent has to ask him to
repeat himself. **Every agent: read this before planning work.** Update the
status column in place; never delete a row. Companion to `AGENT_RESUME_GUIDE.md`.

Statuses: `DONE` (in main + evidence) · `LIVE` (verified on ilwirsports.app) ·
`WIP` · `TODO` · `OWNER` (only the owner can do it) · `BLOCKED`.

Nothing is `LIVE` until the owner Publishes. A push is not a release.

---

## A · Sharing

| # | Request | Status | Note |
|---|---|---|---|
| A1 | og:image must work on WhatsApp shares | DONE `f6f2a6cef` | 14 raster 1200x630 cards; SVG endpoints are dropped silently by every crawler. Hub route heads UNVERIFIED until Publish (loaders need service keys). |
| A2 | Per-page distinctiveness, not one house image | DONE `f6f2a6cef` | Per-sport cards on sport + sport-city hubs, clubs, tournaments. |

## B · Clubs — the owner's #1 complaint ("freaking mazes")

| # | Request | Status | Note |
|---|---|---|---|
| B1 | Delete the 72 legacy club rows — they are tests | OWNER | Prod data. `sessions.club_id`, `tournaments.club_id`, `club_members` reference them. |
| B2 | Delete the `klklkk` test tournament and junk `klllll...` club | OWNER | Prod data. |
| B3 | The 64 international club pages are SEO, **keep them** — but they are not real clubs and must not read as official | TODO | Owner explicitly said keep. They need a distinct presentation from real, member-led clubs. |
| B4 | Redesign the Clubs tab head to toe — contrast, clarity, professional | WIP `2229ed260` | Feature flag `clubs` is currently OFF. |
| B5 | Research how famous apps + Malaysian sports apps do clubs | TODO | Sportall named by owner. |
| B6 | Deep input/output logic for clubs | TODO | |

## C · Ask ILWIR companion

| # | Request | Status | Note |
|---|---|---|---|
| C1 | Make it feel alive — responsive, thinking, human | TODO | |
| C2 | Verify it actually works | TODO | |

## D · /connect (AI assistant connector)

| # | Request | Status | Note |
|---|---|---|---|
| D1 | No back arrow on /connect | DONE `32441aef9` | Same class as the back-nav gaps already fixed elsewhere. |
| D2 | Connector settings should route into Ask with chat open | TODO | |
| D3 | chatgpt.com / claude.ai links are refused in-app (`ERR_BLOCKED_BY_RESPONSE`) | DONE `32441aef9` | Both sites send frame-ancestors/XFO. Must open in a real external browser tab, as other apps do. |
| D4 | Clear, automatic MCP setup guidance | TODO | |
| D5 | Show connected assistants under Connected accounts | DONE `32441aef9` | |
| D6 | Connect/disconnect status control, clearer + higher contrast | DONE `32441aef9` | |

## E · Community Builder (profile)

| # | Request | Status | Note |
|---|---|---|---|
| E1 | Invite link must track the **current** hosted/joined session, not a stale one | DONE `3a7f52c2e` | Owner's own words: it is showing an old session. |
| E2 | Share activity should tie to the session actually being shared | DONE `3a7f52c2e` | |

## F · Store — owner is about to swap live keys

| # | Request | Status | Note |
|---|---|---|---|
| F1 | No errors on a real order | HITPAY_LIVE_PENDING `HITPAY_LIVE_*` | Found + fixed a live/sandbox mismatch: flex-league entry could charge the LIVE host and report "sandbox". All four surfaces now resolve mode through one helper. |
| F2 | Successful payment shows an accepted state, fast and responsive | TODO | |
| F3 | Swap HitPay live keys | OWNER | Keep sandbox until the owner does this. |

## G · Admin

| # | Request | Status | Note |
|---|---|---|---|
| G1 | Every admin tab audited for real input/output logic | TODO | Owner: "feels like dead tabs". |
| G2 | Add **user** recent activity to the admin dashboard | DONE `a5af4524e` | Today only admin activity is shown. |
| G3 | The user map is dead — asked for before, still not working | DONE `304d0a431` | Repeat request. Verify before claiming. |
| G4 | Use spec-kit (constitution/specify/plan/tasks/implement/analyze) for the admin audit | TODO | |

## H · Content, SEO, GEO, AEO

| # | Request | Status | Note |
|---|---|---|---|
| H1 | Run the AI article agent — articles table has 0 rows | TODO | `sitemap-articles.xml` is a valid but empty urlset. |
| H2 | SEO + GEO + AEO review | TODO | |

## I · Compete

| # | Request | Status | Note |
|---|---|---|---|
| I1 | Arena, leagues, team leagues, tournaments, staff — audit + 30-day trend research | TODO | |
| I2 | Test leagues + test accounts for singles / doubles / team / tournament | TODO | Vault has only 2 QA accounts, both Pro. |
| I3 | Session create / host / share walkthrough | TODO | Needs a signed-in session. |

## J · Design

| # | Request | Status | Note |
|---|---|---|---|
| J1 | Light mode: contrast + clarity across every screen in the owner's screenshots | TODO | |
| J2 | Put the dark/light toggle on the Profile tab for easier access | DONE `a4b819d9c` | |
| J3 | Apply the better-ui / apple-design method (token discipline, contrast as a requirement) | TODO | |

## K · Skills / MCP

| # | Request | Status | Note |
|---|---|---|---|
| K1 | MCP skills for admins **and** users | TODO | |
| K2 | Product-import skill: add a product from ChatGPT, generate product photos + brand | TODO | Importer backend already exists — do not rebuild it. |

## L · Standing rules the owner has set

- Record requirements here; never ask him to repeat himself.
- Keep looping; report at the end of each sweep.
- Verify with a live render, not green tests alone.
- Say plainly what is NOT done.

---

## Blocked on something an agent cannot do

- **Signing in.** Entering a password into a form is off-limits, so every
  signed-in surface — Clubs directory, Profile, Store checkout, all of
  /admin — cannot be verified in a browser here. Those changes are typechecked,
  unit-tested and built, and remain UNVERIFIED in a rendered page.
- **Running the AI article engine** (H1). It is an admin UI action behind that
  same sign-in.

## Owner-gated blockers (no agent can clear these)

1. **Publish** — nothing above reaches customers without it.
2. Delete the legacy club rows / test tournament (B1, B2).
3. Swap HitPay live keys (F3).
4. Provision Free-tier and Elite-tier QA accounts (I2).

---

## Sweep 2026-08-28 (b) — the two crashes in the screenshots, and the launch-day payment question

### Fixed

| # | What | Status |
|---|---|---|
| F3 | `permission denied for function verification_stats` on admin Payments Health | DONE |
| F4 | Same fault killing the admin Venue Signals refresh button | DONE |
| F5 | `getVerificationStats` had **no admin check** — added before elevating to service role | DONE |
| F6 | Admin Products page crash generating a product SEO article (`meta_description` > 160) | DONE |
| F7 | Auto-drafted product articles dropped `seo_title` / `meta_description` / `faq` on insert | DONE |
| H3 | Article lifecycle: unpublish when a product stops being purchasable, republish when it returns | DONE |
| F8 | `orders.payment_mode` — sandbox vs live recorded per order, badged in admin | DONE (migration OWNER) |
| G5 | Pending orders showed only a red Cancel with no explanation | DONE |

### The sandbox/live switch — answer

A mode-only toggle in the admin **must not be built**. `HITPAY_MODE` chooses the
host; `HITPAY_API_KEY` and `HITPAY_SALT` authenticate against it, and they are
separate settings. Flipping the mode alone points a sandbox key at
`api.hit-pay.com`, which rejects it — checkout breaks for every customer. A
button cannot flip credentials that live in the deploy environment.

What was built instead: the environment is recorded **per order**, so a test
order is unmistakable next to real money, and `checkHitpayReadiness()` reports
what is missing before the switch is thrown.

### Still owner-gated

1. Apply `20260828120000_orders_payment_mode.sql` (proven against real Postgres, not applied).
2. Swap the HitPay live keys — set `HITPAY_MODE=live` **lowercase**, and the live `HITPAY_API_KEY` + `HITPAY_SALT` together.
3. **Publish** — none of this reaches customers until then.
4. Delete the 72 legacy clubs, the junk club, and the `klklkk` tournament (production rows).

### Found, deliberately not changed

- **`updateOrderStatus` accepts any status string** (`z.string().min(1).max(40)`) from any admin/store_manager. The order state machine exists only in the UI, despite the code comment claiming the server is the authority. Tightening it is a policy decision and a wrong restriction would block real fulfilment on launch day.
- **Five more service-role-only RPCs called with a user client**: `award_xp`, `create_notification`, `admin_broadcast_notification`, `deploy_store_live`, `rollback_store_version`. Whether each was actually revoked depends on catalog state the repo cannot see. Locked by a ratchet test so the list cannot grow.

---

## Sweep 2026-08-28 (c) — after the owner applied the migrations and published

The `TEST ORDER` badges and the pending-order explanation are confirmed live in
the owner's screenshots. `20260828120000_orders_payment_mode.sql` is applied.

### Fixed

| # | What | Status |
|---|---|---|
| F9 | `meta_description` crash was **still live** in `admin-articles-ai.functions.ts` — a second copy of the schema. Both drafters now share one coercion module | DONE |
| H4 | A product article could **never** be published: the readiness gate scored it as a sport×city hub, costing 36 of 90 points. Gate is now kind-aware | DONE |
| H5 | Product articles had no hero — the drafter never read the product's own photos | DONE |
| G6 | Orders admin had no urgency: ten status tabs, newest-first. Now shows hours-to-dispatch, sorts late-first, counts overdue (Shopee "Days to Ship" model) | DONE |
| B6 | **Club discovery did not exist.** `listClubs` returned only clubs you had already joined | DONE |
| B7 | `clubs.listing_kind` separates the ~113 SEO directory pages from joinable community clubs | DONE (migration OWNER) |

### Research actually run (citations)

- Shopee MY Seller Education — Days to Ship, late shipment, auto-cancellation: `seller.shopee.com.my/edu/article/1136`
- Shopee MY — tracking shipments / To Ship bucket: `seller.shopee.com.my/edu/article/16782`
- Shopee MY — completed orders exclude unpaid/cancelled/refunded: `seller.shopee.com.my/edu/article/3876`
- Shopify Developers — fulfillment order actions: `shopify.dev/docs/apps/build/orders-fulfillment/order-management-apps/build-fulfillment-solutions`

### Owner-gated

1. Apply `20260828140000_clubs_listing_kind.sql` (proven against real Postgres).
2. Publish, so the article + clubs + orders fixes reach the app.
3. Delete the 72 legacy clubs and the `klklkk` tournament if they should not remain as directory pages.

### Still not done

Clubs tab visual redesign, the Ask companion, MCP skills for users/admins, the
product-import skill, leagues/tournaments guidance copy, light-mode contrast
pass, blog-post click-through, and the admin back-hierarchy. Signed-in
verification remains impossible for an agent that cannot enter a password.

## N · Spec 021 — Trust, admin authority & MCP closure (Phase B)

| # | Request | Status | Note |
|---|---|---|---|
| N1 | Finish Spec 021 Phase B: implement every open task, do not leave a box unticked | WIP `07d1ffa3a` | 70 of 72 tasks ticked on `fix/017-launch-blockers`. T065 (serial gate) and T066 (this handoff) are the remainder. Not pushed, not published. |
| N2 | Admin numbers must be exact, not sampled | DONE `07d1ffa3a` | `admin-exact-reads.server.ts` removes the 1000/20000/2000-row caps in email stats, join funnel and engagement. PGlite-proven. Live rows UNVERIFIED. |
| N3 | One merged user journey per player in the admin sheet | DONE `07d1ffa3a` | 13 adapters, no contact columns, worship rows dropped, global cursor, durable read/denied audit, six-state tab. |
| N4 | Store buyer surfaces must not lie about state | DONE `07d1ffa3a` | Six states pinned per surface; `orders.tsx` was English-only and is now on the request locale. |
| N5 | Apply the spec-021 migrations | OWNER | `20261017090000` … `20261019100000` await a catalog precheck and `lock_timeout ≤ 8s`. Never applied by an agent. |
| N6 | Publish the build and run Phase D | OWNER | A push is not a deploy. `/version.json` must equal the pushed SHA before Phase D means anything. |
