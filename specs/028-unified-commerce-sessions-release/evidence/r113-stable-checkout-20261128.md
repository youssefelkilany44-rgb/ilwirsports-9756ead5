# R113 - stable payment controls, 2026-11-28

Owner six annotated screenshots: order 267bd375, MYR 33.25 after MYR 1.75 Pro savings. Production read-only: R112 served source matches c09cdf74f; order pending, sandbox, active reservation at read; one ready Sandbox HitPay attempt and pending payment row, one receipt-upload binding and object, simulation marker present, no manual payment evidence; global Live. Unlike R112's untouched draft, this is an initiated payment with isolated test history. No real-money action, order mutation, mode flip or provider cancellation performed.

Source:
- Resolve merchant global/domain/product selections separately from authorization. On recorded-mode mismatch keep configured controls but no new payment authorization. Unknown mode, stale authority, failed quote and revoked rail remain fail-closed.
- Member and guest checkout retain controls through refetch, replace mode-hold card with compact payment reconciliation explanation, suppress stale QR, preserve order identity/quote and selected method. Member requires fresh global and order authority. Customer commerce events invalidate scoped checkout-rails as well as orders/cart/receipts/library.
- Large test banner removed; retain concise truthful test-action disclosure. Administrator-only verified configured QR preview displayed directly, warning that scanning transfers real money; the downloadable sandbox QR remains non-payable. Guest QR download in section. Shared receipt OCR remains advisory; loading feedback uses accessible busy/spinner.
- Membership labels stable during background refresh; current HitPay-only recurring policy and v2 lease/mode fences retained.
- Obsolete FR-019-13 test used superseded v1 claim/RPC and did not supply current payment authority; replaced with 12 tests of real current handler using explicit fake provider/RPC authority: both modes create/reuse, stale mode rejection (3 states), mid-operation mode change, read-only exact recovery, uncertain recovery and disabled rail. No production handler weakened.

Testing: final 15 selected suites, 153/153 passed including R112 PGlite, QR UI, guest, global mode, product toggles, WhatsApp, membership and receipt OCR RPC contract. Diff whitespace check clean. This is not real provider OCR or authenticated two-client latency evidence.

Outstanding: provider-confirmed retirement/reconciliation of already-issued test attempts and safe Live re-entry with preserved historical records; Live-to-Sandbox isolation, actual five buyer journeys and admin/two-client toggle tests, p95 and real provider/OCR acceptance. Do not reclassify or delete payment evidence. No new migration in this change. Production release pending protected guard and served fingerprint.
