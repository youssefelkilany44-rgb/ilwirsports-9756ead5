# PRD — ILWIR Store

**Owner area**: Commerce | **Owning specs**: 006, 011, 013, 015, 019, 021 (MCP closure) | **Status**: shipped, payments sandbox-only
**Source of truth**: `src/lib/store/product-authority.server.ts`, `src/lib/store/store-product-schema.ts`, `src/lib/store/product-lifecycle.ts`, public views `store_public_products`, `store_public_product_packages`

## 1. Goal

Muslim-friendly sports gear, digital goods and event packages sold with a trustworthy, luxury, mobile-first checkout. One pricing formula (Constitution II). No paid door without a working rail (X).

## 2. Users

| Persona | Job to be done |
|---|---|
| Store buyer | Find modest kit fast, see full price up front, pay with trusted method, track order |
| Member (Plus/Pro/Elite) | See member price/early access honestly |
| Store manager | Create/edit/publish/archive products from admin UI **or** MCP connector with identical rules |
| Admin | Refunds, order status, audit |

## 3. Journeys

1. Discover: Home strip / `/store` → collection → product page (media, video, 360 spin, packages, variants).
2. Decide: size/colour/package; customer input fields (name print etc.); full total incl. delivery shown before checkout.
3. Pay: guest checkout allowed; HitPay sandbox (LIVE NO-GO). Free claims create no accounts.
4. After: order page, email receipt, status updates, digital download (signed, limited).
5. Staff: draft → preview → publish/scheduled publish → unpublish → archive → restore-to-draft → delete-if-never-ordered.

## 4. Requirements (current + 021)

- ST-1 Public catalogue reads only public views; QA/test products never appear (021 FR-007), incl. sitemap and JSON-LD.
- ST-2 Price displayed = price charged; compare-at only when truthful.
- ST-3 Checkout ≤ 12–14 form elements (Baymard benchmark); guest path; total visible before payment step.
- ST-4 Trust cues near pay button: secure-payment badge, returns summary, contact; no fake urgency.
- ST-5 Every catalogue operation in admin UI also possible via MCP with preview/confirm + one audit event (021 FR-020..030).
- ST-6 Digital assets in private bucket, signed short-lived URLs, download limits enforced server-side.
- ST-7 Packages (`product_packages`) editable by staff (021 FR-029 adds the only write path).

## 5. Conversion & trust design (research-backed)

- Baymard: 70.22% average cart abandonment; top causes extra costs 40%, forced account 18%, distrust 19%, long checkout 17%, no up-front total 12%. Design answers: up-front total, guest checkout, short form, trust badges, clear returns.
- Luxury cues: generous whitespace, restrained palette, large product media, one primary CTA per view, motion ≤ 200 ms, no pop-ups during checkout.
- Modesty (Constitution VII): imagery reviewed for brand/modesty before publish.

## 6. Metrics

| Metric | Target |
|---|---|
| Product view → add-to-cart | ≥ 8% |
| Checkout start → paid (sandbox now) | ≥ 55% once LIVE |
| QA products visible publicly | 0 |
| MCP catalogue parity gaps | 0 (from 10) |

## 7. Open items

- HitPay LIVE: NO-GO; owner item (plan IDs, LIVE keys, webhook salt verification).
- PHD5-004 `/store` latency: separate perf spec.
- Return policy copy final owner review.
