# Requirements quality checklist — Spec 019 (`/speckit-checklist`)

## Completeness
- [x] Every product_kind × billing_model pair has a defined buyer journey (data-model.md table).
- [x] Publish and unpublish each have an explicit effect list, and unpublish is the inverse.
- [x] Every HitPay surface (store, memberships, club fees, entries, Flex, refunds) is covered for mode binding.
- [x] The owner's live-flip steps are documented (research + recon checklist, 13 steps).
- [x] Out-of-scope items are explicit (subscription products, AI auto-publish, Sellvia integration).

## Clarity / no ambiguity
- [x] "Free" is defined as billing_model=free, not a new kind (Q1).
- [x] "Automatic SEO" is defined as deterministic fill-empty-only and never overwrites (FR-019-04, Q3).
- [x] Launch audience, frequency cap and quiet hours are defined (Q5).
- [x] Article-on-unpublish is defined as draft, not delete (Q4).

## Consistency
- [x] One publish authority; the legacy tool is removed (FR-019-02).
- [x] One JSON-LD builder shared by the PDP and the validator tool.
- [x] One pillar list (PRODUCT_ARTICLE_PILLARS).
- [x] Mode source = the record's payment_mode everywhere (store already, memberships/clubs/entries added).

## Safety (constitution)
- [x] No invented claims, reviews or ratings in generated SEO or articles.
- [x] All side effects are idempotent (dedupe keys, upserts, first-publish guard).
- [x] Migrations are forward-only, idempotent and grant nothing to anon.
- [x] No secret values in code; health shows names/booleans only.
- [x] `HITPAY_DEBUG` is redacted.

## Measurability
- [x] Every FR maps to ≥1 task with a named test file (tasks.md).
- [x] Phase D v5 live cases are listed for every kind × billing pair and for the HitPay flip (quickstart.md).

## Accessibility / i18n / mobile
- [x] New strings and the email template exist in all 7 locales (en block is the type source: `} as const;`).
- [x] Any new UI (health panel rows) uses 44px targets and is 375px-safe.
