# Evidence — Spec 014

Every claim in this programme points at a file in this directory. A claim without an evidence
file is an opinion.

---

## Evidence classes

| Class | Means | Cannot prove |
|---|---|---|
| `SOURCE` | code exists and was read at a named SHA | that it runs, deploys, or works |
| `TESTED_LOCAL` | a command ran locally with output | anything about production or the deployed site |
| `LIVE_DB` | read from the production database | that any UI shows it |
| `DEPLOYED_BROWSER` | observed in a browser against the deployed site | anything a provider must confirm |
| `PROVIDER_VERIFIED` | confirmed in HitPay / FCM / GA4 / the email provider's own record | — |

**Promotion is forbidden.** `SOURCE` never becomes `VERIFIED` by confidence. `CODE_READY`
never becomes `VERIFIED` without runtime evidence. Registration is not delivery. Enqueue is
not send. A green unit test is not a deployed behaviour.

---

## Required header

Every evidence file begins with:

```
Task:            T-014-0xx
Date:            YYYY-MM-DD (Asia/Kuala_Lumpur)
Repo SHA:        <40 chars>
Deployed SHA:    <40 chars | UNKNOWN>
Evidence class:  SOURCE | TESTED_LOCAL | LIVE_DB | DEPLOYED_BROWSER | PROVIDER_VERIFIED
Verdict:         VERIFIED | FAILED | BLOCKED(<gate>) | PARTIAL | NOT_DONE
```

`Deployed SHA: UNKNOWN` is acceptable and honest. A guessed SHA is not.

---

## Recording rules

1. **Paste real output.** Commands appear with their actual stdout, not a summary of it.
2. **A negative control per claim.** Especially before reporting an absence — a zero grep result
   is usually a naming mismatch, which is exactly how `from("notifications").insert` was once
   read as "no customer notifications exist" when the real path is `rpc("create_notification")`.
3. **Label CDP as CDP.** Playwright may fail to launch on the owner's machine. CDP evidence is
   acceptable and must **never** be reported as a Playwright pass.
4. **Partial is partial.** Four of six steps proven is `PARTIAL`, never `VERIFIED`.
5. **No secrets.** Salts, keys and tokens are referenced by name and matched by computation,
   never printed. A sandbox value in a screenshot is tolerable for sandbox and never for live.
6. **Record failures.** A failed attempt is evidence. Deleting it is how a programme convinces
   itself it is further along than it is.
7. **Date everything.** Live figures drift. An undated live number is unusable within a day.

---

## Index

### Wave 0 — proof infrastructure

| File | Task | Class |
|---|---|---|
| `task-census.md` | T-014-001 | SOURCE |
| `pr9-membership-42.md` | T-014-002 | TESTED_LOCAL |
| `ci-health.md` | T-014-003 | PROVIDER_VERIFIED |
| `pr1-disposition.md` | T-014-004 | SOURCE |
| `deployed-sha.md` | T-014-005, T-014-090 | DEPLOYED_BROWSER |
| `backward-compat-baseline.md` | T-014-006 | LIVE_DB |

### Wave 1 — money

| File | Task | Class |
|---|---|---|
| `hitpay/webhook-shape.md` | T-014-010 | PROVIDER_VERIFIED |
| `hitpay/salt-match.md` | T-014-011 | PROVIDER_VERIFIED |
| `hitpay/webhook-config.md` | T-014-012 | PROVIDER_VERIFIED |
| `hitpay/unknown-topic.md` | T-014-013 | PROVIDER_VERIFIED |
| `hitpay/sandbox-matrix.md` | T-014-014 | PROVIDER_VERIFIED |
| `reservation-lifecycle.md` | T-014-015 | LIVE_DB |
| `reservation-concurrency.md` | T-014-016 | TESTED_LOCAL |
| `refund-restock.md` | T-014-017 | PROVIDER_VERIFIED + LIVE_DB |

### Wave 2 — media

| File | Task | Class |
|---|---|---|
| `media/hero-still.md` | T-014-020 | DEPLOYED_BROWSER |
| `media/thumbnails.md` | T-014-021 | DEPLOYED_BROWSER |
| `media/desktop-nav.md` | T-014-022 | DEPLOYED_BROWSER |
| `media/package-sync.md` | T-014-023 | DEPLOYED_BROWSER |
| `media/delivery-ladder.md` | T-014-024 | DEPLOYED_BROWSER |
| `media/cls-zoom.md` | T-014-025 | DEPLOYED_BROWSER |
| `capabilities/atoms.md` | T-014-030 | TESTED_LOCAL |

### Wave 3 — support

| File | Task | Class |
|---|---|---|
| `support/cta-reversal.md` | T-014-040 | DEPLOYED_BROWSER |
| `support/authenticated-thread.md` | T-014-041 | DEPLOYED_BROWSER + LIVE_DB |
| `support/guest-context.md` | T-014-042 | DEPLOYED_BROWSER |
| `support/admin-fanout.md` | T-014-043 | LIVE_DB + PROVIDER_VERIFIED |
| `support/reply-fanout.md` | T-014-044 | DEPLOYED_BROWSER + PROVIDER_VERIFIED |
| `support/redaction-dedupe.md` | T-014-045 | TESTED_LOCAL + PROVIDER_VERIFIED |
| `support/quick-actions.md` | T-014-046 | DEPLOYED_BROWSER |

### Wave 4 — admin and orders

| File | Task | Class |
|---|---|---|
| `admin/surface-matrix.md` | T-014-050 | DEPLOYED_BROWSER |
| `admin/product-field-matrix.md` | T-014-051 | DEPLOYED_BROWSER |
| `admin/product-create.md` | T-014-052 | DEPLOYED_BROWSER |
| `admin/lifecycle.md` | T-014-053 | DEPLOYED_BROWSER |
| `admin/preview-parity.md` | T-014-054 | DEPLOYED_BROWSER |
| `admin/order-chain.md` | T-014-055 | DEPLOYED_BROWSER + LIVE_DB |
| `admin/order-ops.md` | T-014-056 | DEPLOYED_BROWSER |
| `admin/denied-side.md` | T-014-057 | LIVE_DB |
| `customer/order-states.md` | T-014-058 | DEPLOYED_BROWSER |

### Wave 5 — measurement and delivery

| File | Task | Class |
|---|---|---|
| `analytics/purchase-dedupe.md` | T-014-070 | PROVIDER_VERIFIED |
| `analytics/consent-measurement.md` | T-014-071 | PROVIDER_VERIFIED |
| `analytics/ga4-funnel.md` | T-014-072 | PROVIDER_VERIFIED |
| `analytics/refund-event.md` | T-014-073 | PROVIDER_VERIFIED |
| `notifications/device-push.md` | T-014-074 | PROVIDER_VERIFIED |
| `notifications/email-delivery.md` | T-014-075 | PROVIDER_VERIFIED |
| `notifications/truth-split.md` | T-014-076 | LIVE_DB + PROVIDER_VERIFIED |

### Wave 6 — deployed acceptance

| File | Task | Class |
|---|---|---|
| `browser/store-matrix.md` | T-014-091 | DEPLOYED_BROWSER |
| `browser/trust-sweep.md` | T-014-092 | DEPLOYED_BROWSER |
| `browser/seven-tab.md` | T-014-093 | DEPLOYED_BROWSER |
| `browser/antigravity-pass.md` | T-014-094 | DEPLOYED_BROWSER |
| `completion-report.md` | T-014-095 | aggregate |

---

## Baseline measured 2026-09-20 (LIVE_DB)

Recorded so drift is detectable. **Re-measure before use; do not cite these as current.**

| Metric | Value |
|---|---|
| Products | 12 (4 published, 8 archived) |
| Orders | 60 · gross 470,405 cents MYR |
| Feed | 30 items, 3 skipped |
| Flagship | ILWIR Obsidian Energy `fcab8016-5601-4470-92fe-851983087dfb`, preorder, 7900 cents, `primary_media=video` |
| Flagship variants | 32 (XS–6XL), all `stock=0 reserved=0` |
| Packages | Signal Jersey 7900 · Match Kit 11900 · Complete Player System 14900 |
| Support threads | 4, all open |
| `refund_requests` | 0 rows |
| FCM | 7 tokens / 5 users / **0 dispatch attempts** |
| Email | 18 sent / 0 failed (app-side log only, 7d) |
| Offers active | 0 · Boosts active | 1 |
| Absent tables | `push_tokens`, `push_dispatch_attempt`, `attendance_scan_nonces` |

**Zero stock is not a launch blocker** — the flagship is `preorder=true`. This correction is
recorded because it was previously misreported as blocking.

---

## Known-broken tooling

| Tool | State |
|---|---|
| GitHub Actions | **dead** — run #262 at `3f47df11`: 0 ms billable, 3 s wall, `failure`, log archive 404 |
| `admin_list_tables` (ILWIR MCP) | `[schema_read_failed] Schema discovery failed.` |
| Playwright on owner machine | may not launch — use CDP and label it |
| `npx vitest run` | hijacked by the storybook workspace — use `--project unit` |
| `typecheck` / `build` | stamp `public/version.json` as `build: "unknown"` in some shells — restore, never commit |

**Column facts — never guess.** `product_variants.title`, `.is_active`, `.preorder` and
`orders.provider_refund_status` **do not exist**. Real `product_variants`: `id, product_id,
sku, gtin, mpn, size, color, sort, stock, reserved, package_id, price_cents`.
