# Spec 016 — Launch money paths, admin-speed store, host MCP, and public growth (SEO/AEO/GEO)

**Status:** Phase A (specify → clarify → plan → tasks → analyze) · **Created:** 2026-10-06 · **Owner:** Yusuf
**Base:** `main` = `a4888e3c2` (live on ilwirsports.app, bundle-verified 2026-10-05 23:40 +08)
**Branch:** `fix/016-launch-money` (worktree `_codex_work/phase-c-0929`)
**Inputs:** `deliverables/gstack/raw-1005/{investigator-ledger,qa-fcm-email-hitpay,design-i18n-audit}.md`
(workspace `workspace-move-recovery`), `evidence/store-first/LAUNCH_READINESS_2026-10-05.md`, owner request 2026-10-06 00:24.

## 1. Why

The owner is about to (a) flip HitPay to live, (b) invite people to the Flex League, and (c) sell
memberships and store products. The 2026-10-05 audit team found that money and messaging paths still have
silent failures. These are not visible in the UI, so a customer would be the first to notice.

## 2. User stories (priority order)

| ID | As a… | I want… | so that… | P |
|---|---|---|---|---|
| US-1 | buyer | a receipt email the moment HitPay confirms payment | I trust the store | P0 |
| US-2 | shop owner | a "new sale" email/push for every paid order | I can fulfil fast | P0 |
| US-3 | shopper | a product page that never crashes, and a guest path from checkout | I can buy without an account | P0 |
| US-4 | Flex player | confirming a result to move ratings **and** award Honours XP | the league feels fair | P1 |
| US-5 | owner | step-by-step HitPay live-flip and rollback instructions | I can take real money safely | P0 |
| US-6 | owner (admin) | Save on a published product to be live on the store within seconds, with no confusing preview step | editing feels like Shopify/Shopee | P1 |
| US-7 | owner via ChatGPT (ILWIR MCP connector) | to add a product (JSON or Shopee/Shopify URL) and edit/publish any field | I can run the store from chat | P1 |
| US-8 | host | to run every session operation from MCP and the app: create, edit, cancel, lock, roster, message, check-in, recap | hosting is effortless | P1 |
| US-9 | anyone sharing a session | the share link and preview card to stay correct after the host edits the session | links never break | P1 |
| US-10 | searcher / AI assistant | public Home, Sessions, Clubs and Deen pages to be indexable, answer-ready (FAQ) and entity-rich | ILWIR shows up in Google and in AI answers | P2 |
| US-11 | new member | an obvious Settings entry and first-visit guidance on Profile | I'm never lost | P2 |
| US-12 | owner | push notifications proven on a real device | I can rely on reminders | P1 |

## 3. Functional requirements

### Money & messaging (P0/P1)
- **FR-016-01** The transactional outbox drain (`/api/public/push-dispatch`) runs every minute regardless of push campaigns or FCM config. *(was gated on `promoted>0`; 24 jobs stuck since 2026-10-02)*
- **FR-016-02** A failed `store_settings` read in `TrustRow` falls back to i18n copy and never reaches an error boundary.
- **FR-016-03** Signed-out `/checkout` offers Sign in **and** a guest path, with copy in all 7 locales.
- **FR-016-04** The in-app Flex confirm uses `confirm_flex_match_result` (Honours XP + standings + rating in one transaction).
- **FR-016-05** The email 409 `run_failed` retry is covered by a behavioural test: retry once with a derived key; other errors are not retried.
- **FR-016-06** `push_dispatch_attempts` records the FCM `provider_message_id` so delivery can be traced.
- **FR-016-07** HitPay dashboard JSON event webhooks either verify or are explicitly unregistered. A live flip never relies on them; the per-request form-HMAC webhook (33/33 verified) is the authority.
- **FR-016-08** A sandbox refund is exercised end to end before the live flip (0 refunds ever recorded).

### Store admin speed (P1)
- **FR-016-10** Saving a **published** product writes straight to the live catalogue. The store shows the change within ≤ 60 s on a cold load and immediately on the editor's own device, via React Query invalidation of store keys.
- **FR-016-11** Preview routes (`/admin/store/preview/*`) are removed from the primary admin navigation, or relabelled "See as customer" pointing at the real PDP. Draft products still never charge or auto-publish (AGENTS.md).
- **FR-016-12** The MCP covers product create (JSON), import (Shopee/Shopify URL where supported), field edit, media, variants and publish. Each is admin-gated and audit-logged.

### Sessions & host MCP (P1)
- **FR-016-20** The MCP covers host operations on the host's own sessions: create, edit (time/venue/capacity/price/description), cancel, lock/unlock joins, roster, message attendees, start check-in QR, resolve attendance review, and close/recap. Each requires host-or-admin ownership. A host alone never validates attendance (AGENTS.md).
- **FR-016-21** Session share URL is stable across edits (slug or id never invalidated), and the OG card reflects the latest title/time within ≤ 5 min.

### Growth (P2)
- **FR-016-30** Home, `/sessions`, `/clubs` and `/deen` have a complete `head()`: title, description, canonical, og/twitter and hreflang.
- **FR-016-31** JSON-LD:
  - Organization / SportsOrganization (areaServed MY) site-wide
  - `Event` on session pages
  - `SportsTeam`/`Organization` on club pages
  - `FAQPage` on Deen and Sessions hubs (AEO)
- **FR-016-32** `robots.txt` allows the public tabs and named AI crawlers. `llms.txt` lists the public hubs. The sitemap includes the public hubs, sessions and clubs.
- **FR-016-33** Deen public content is generic and sincere (prayer-time explainer, sport-and-faith guidance, duas library). User worship data is never indexable or exposed (AGENTS.md).
- **FR-016-40** Profile shows a visible Settings entry (gear top-right plus a "Settings & privacy" row) and a one-time, dismissible, reduced-motion-safe first-visit hint.

## 4. Non-goals
- Native Android (Capacitor) push plugin. This is a product decision and is tracked as an open item (OI-2).
- Switching HitPay to live. That is an **owner action** (US-5 delivers the runbook only).
- Messaging the Lovable agent.

## 5. Clarifications (resolved by evidence, 2026-10-06)
| Q | Answer | Evidence |
|---|---|---|
| Will turning on the drain spam real customers? | No. 8 store jobs go to the QA domain (sandbox orders) and 16 support pushes to 4 QA users. | live SELECT 2026-10-06 00:40 |
| Do membership tiers need live plan IDs? | No. All `hitpay_plan_*_id` are NULL; the amount+cycle path is used. | qa-fcm-email-hitpay.md §C |
| Does the confirm RPC work for a signed-in player? | Yes. Proven live 2026-10-05 as `qa+wb-flexB`, `200 {"ok":true}`. | LAUNCH_READINESS §2 |
| Is guest checkout multi-item? | No. It is single-item from the PDP (`checkout.guest.tsx` search: variant/qty/slug), so signed-out cart users go back to the store. | `checkout.guest.tsx:39` |
| Open | OI-1: delete preview routes or relabel? → default **relabel + hide from nav** (reversible). OI-2: native push? → owner. OI-3: Plus Locker discount? → owner. | |

## 6. Success criteria
- SC-1: `store_paid_delivery_jobs` / `support_delivery_jobs` with `status='queued' AND created_at < now()-5min` = **0** after publish.
- SC-2: The PDP renders when `getStoreTrustSettings` throws (test).
- SC-3: The first in-app Flex confirm after publish writes `xp_events` with source `flex_honours`.
- SC-4: Admin edits a published product's title and `/product/<slug>` shows it within 60 s (Phase D, timed).
- SC-5: Lighthouse SEO ≥ 95 on `/`, `/sessions`, `/clubs`, `/deen`; Rich Results test passes for Event and FAQPage.
