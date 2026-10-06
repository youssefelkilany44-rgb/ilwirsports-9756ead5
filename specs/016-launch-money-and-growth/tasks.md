# Tasks — Spec 016 Launch money paths, admin-speed store, host MCP, public growth

**Base:** `a4888e3c2` · **Branch:** `fix/016-launch-money` · Status markers: `[x]` source + local tests ·
`[✓]` runtime-proven live (Phase D only) · `[!]` blocked/owner · `[ ]` open.

## Plan (one paragraph per area — plan.md is folded in here for this hardening spec)
- **Money/messaging:** these are minimal, local fixes at the exact faulty line, each pinned by a source or behaviour test in `src/test/launch-money-016.test.ts`. The fixes cover the outbox drain gate, TrustRow `throwOnError`, the signed-out checkout dead end, the Flex confirm RPC, and the per-endpoint webhook salt. There are no migrations.
- **Store speed:** there are no server or edge cache headers, so the client is the only cache. Admin saves invalidate `["storefront"]`, and the storefront refetches on mount and focus. Preview is hidden, not deleted, because `Storefront.tsx` links to it by its exact path.
- **Host MCP:** new tools wrap `src/lib/session-host-ops.server.ts`. That module mirrors `assertHost` plus admin and reuses the same tables, change log and notification helper. It has no attendance-validation path.
- **Growth:** reuse the `seo-jsonld` helpers. A new `buildHubHead` helper feeds the hubs, Deen gets a guest/member split (`PublicDeenView` vs the private `DeenPage`), and hreflang is emitted only where a locale twin exists.

## Analyze (cross-check spec ↔ tasks ↔ tests)
Every FR below maps to one task and at least one pinned test. Clarifications are recorded in spec §5. Two FRs are deliberately not done in source: FR-016-06 (provider_message_id needs a migration, owner-gated) and FR-016-08 (a sandbox refund is a runtime action). Both are listed under Phase D.

| Task | FR | Status | Commit | Test |
|---|---|---|---|---|
| T001 Outbox drain pinged every cron run | 01 | [x] | 689bb6ae0 | launch-money-016 FR-016-01 |
| T002 TrustRow non-fatal | 02 | [x] | 689bb6ae0 | FR-016-02 |
| T003 Signed-out checkout guest path (7 locales) | 03 | [x] | 689bb6ae0 | FR-016-03 |
| T004 Flex confirm via `confirm_flex_match_result` (Honours) | 04 | [x] | 689bb6ae0 | FR-016-04 |
| T005 Email 409 retry behavioural test | 05 | [x] | 689bb6ae0 | FR-016-05 |
| T006 `push_dispatch_attempts.provider_message_id` | 06 | [!] migration — owner-gated | — | — |
| T007 HitPay per-endpoint webhook salt (`HITPAY_*_WEBHOOK_SALT`) | 07 | [x] | a10d44717 | FR-016-07 + hitpay suites |
| T008 First sandbox refund | 08 | [!] runtime — Phase D L4 M3 | — | — |
| T010 Admin save → storefront within seconds | 10 | [x] | da50e3528 | FR-016-10 |
| T011 Hide Preview; "View store" opens real /store; honest toast/copy | 11 | [x] | da50e3528 | FR-016-11 |
| T012 MCP store tools: live edit (catalog truth), draft from JSON, unpublish/archive | 12 | [x] | df9c86430 | mcp-host-store-016 |
| T020 MCP host tools ×8 (host-or-admin; no attendance validation) | 20 | [x] | df9c86430 | mcp-host-store-016 + registry/boundary/matrix |
| T021 `/join/<slug>` preview follows edits (MY time) | 21 | [x] | b79e18f5b | FR-016-21 |
| T030 Hub heads (twitter/og/canonical) | 30 | [x] | 233fc1710 | growth-016, tab-routes-seo-meta |
| T031 JSON-LD Breadcrumb + FAQPage on hubs + Deen; visible FAQ | 31 | [x] | 233fc1710 | growth-016 |
| T032 Sitemap hubs; hreflang only for real twins; llms.txt truth | 32 | [x] | 233fc1710 | growth-016, root-hreflang, seo-sitemap |
| T033 Public Deen (library + FAQ; worship data private) | 33 | [x] | 233fc1710 | growth-016 |
| T040 Profile: Settings & privacy + Help rows, Membership row fixed, one-time gear hint | 40 | [x] | 233fc1710 | growth-016 |

## Open (owner / later)
- OI-2 Native Android push (Capacitor plugin) — product decision.
- Shopify import adapter (Shopee `shopee.com.my` only today).
- Clubs hub for guests: `listClubs` needs auth. Guests see an empty list until there is a public listing function (seo-public pattern). The hub FAQ and head still render.
- Hub FAQ visible copy is English only, matching the JSON-LD; i18n is a follow-up.
- F-005 LCP and F-001 admin cold-load blank are unchanged.

## Gates (2026-10-06)
- `tsc --noEmit` exit 0.
- Sweep of 414 test files: 3622 passed / 4 failed / 101 skipped. The 4 failures are **pre-existing and identical on `a4888e3c2`** (proven in a detached base worktree: same 4 failures, 60 passed):
  - CERT-2 quote fail-closed
  - notify-admins-on-sale key
  - store-e2e digital `product_kind`
  - store-e2e member tier
