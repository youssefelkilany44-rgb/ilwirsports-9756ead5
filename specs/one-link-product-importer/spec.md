# Spec — One-Link Product Importer (Shopee / AliExpress → ILWIR draft)

**Status:** SPECIFIED (not built). Owner-gated for publish. **Author:** agent, 2026-08-19.
**Pipeline:** `/speckit.specify` (this doc) → `clarify` → `plan` → `tasks` → `implement`.

## Problem
Adding a store product today is manual: title, copy, price, stock, images, variants, feeds.
The owner wants the Kopy / PagePilot / Glitching experience: paste ONE AliExpress or Shopee
product URL and get a **ready-made DRAFT** product (title, description, price, images, variants)
that an admin reviews and publishes. Speed without sacrificing catalog truth.

## Non-negotiable invariants (from project constitution + AGENTS.md)
1. **Never invent catalog truth.** Imported fields are *suggestions*; anything the scraper cannot
   prove (stock, GTIN/MPN, shipping, brand claims) stays `null`/unknown until a human confirms.
2. **Drafts never charge and never auto-publish.** Import creates `status='draft'` only. Publish
   remains an explicit owner/admin action (Git≠Live; publication is owner-gated).
3. **Image rights + modesty.** Imported images must pass the brand-guardian (crest/kit rules,
   compression modesty) before they can be published. Import may stage images but flags them
   `needs_review`.
4. **Least privilege.** The scraper runs server-side, never exposes supplier credentials, and never
   writes to public tables directly.

## User stories
- **US1 (admin):** As a store admin, I paste a Shopee/AliExpress URL and press "Import", and within
  a bounded time I get a draft product pre-filled with title, description, base price, currency,
  images, and size/color variant guesses, so I can review and publish in minutes not hours.
- **US2 (admin):** As a store admin, I see a confidence/`needs_review` flag on every imported field
  so I know exactly what to verify before publishing.
- **US3 (owner):** As the owner, imported products cannot go live, charge, or enter channel feeds
  until I explicitly publish them with complete catalog truth.

## Acceptance criteria
- AC1: `importProductFromUrl(url)` returns a deterministic draft payload; on any scrape failure it
  degrades to a safe error (fail-closed), never a half-written product.
- AC2: The created row has `status='draft'`, `needs_review=true`, and no GTIN/MPN/stock invented.
- AC3: Price is imported as supplier cost; the admin sets the ILWIR retail price (pricing is a
  separate, owner-controlled decision — see PRICING_CONSTITUTION).
- AC4: Images are staged to the private bucket and marked `needs_review`; none are public until approved.
- AC5: A unit/integration test mocks the scraper and asserts AC1–AC4 (no live network in CI).
- AC6: Rate-limited + audited (admin audit log entry per import).

## Out of scope (this spec)
- Auto-publish, auto-pricing, auto-stock sync, supplier order routing, dropship fulfilment.
- Live scraping in CI (mocked only). Marketplace ToS review is a prerequisite before LIVE enablement.

## Open questions (for `/speckit.clarify`)
- Q1: Which supplier sources first (AliExpress only?) and is scraping them acceptable under their ToS?
- Q2: Where does the scraper run (server fn vs. a scheduled worker) given Lovable serverless timeouts?
- Q3: Image re-hosting: proxy vs. download-and-reupload (rights + hotlink protection)?

## Risks
- Marketplace anti-bot / ToS → keep import OWNER-gated and human-reviewed; prefer official APIs if any.
- Bad imported copy → `needs_review` gate + brand-guardian before publish.
