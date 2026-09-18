# ILWIR SPORTS — Final Release Report (Convergence Program 2026-09-17)

Branch: `program/ilwir-convergence-2026-09-17` · Base: `origin/main b1a0c9df5`
Commits: 14 (8490bf79 → d4617a07) · Diff: 143 files, +1,519 / −12,359
Production build: GREEN (requires NODE_OPTIONS=--max-old-space-size=8192 on this PC)
TypeScript: clean · Domain tests: 1,821+ pass, 0 failures

## What shipped

### P0 — user-visible breakage eliminated
1. Store flagship restored to ILWIR Obsidian Energy (head/OG/JSON-LD, placeholder 301, owner restore SQL).
2. /discover 500 → 200 for signed-out visitors (admin-Proxy throw moved inside try/catch).
3. Six more route-500s closed the same way: city/club/tournament/profile SEO hubs, blog articles, author pages, product PDP (all degrade to empty/null/404, never white-500). Locked by 7-test seo-degraded-fallback suite.
4. Session-join confirmation email was silently dropped on every join (unregistered template) — registered; join path now logs non-sent reasons.

### P0/P1 — money correctness
5. Host-console session cancels now write the payment_refund_events ledger (previously zero refund obligation — silent loss).
6. Membership double-subscribe on double-click closed (pending-intent reuse).
7. Renewal double-apply closed (one charge as charged+completed no longer grants two periods).
8. Initial activations with absent amount now hold for reconciliation.
9. Self-cancel answers providerCancel state instead of a bare ok (charges no longer continue silently).
10. Session joins refused for cancelled/completed/ended sessions; kicked rows cannot launder through cancelParticipation; club-scoped creation requires owner/admin; started sessions lock time/capacity/fee.
11. Admin money controls gated: payment-status select, DuitNow approve, payments Approve, membership Approve, payout compute, campaign Queue-now — all confirm; role grant/revoke confirm + auditSafe; broadcast create/cancel/dispatch audit.

### Privacy, locale, faith
12. OG share cards honour is_public (no private names on public cards).
13. Root hreflang en-MY/ms-MY/x-default on every route (closes the ~1.5k duplicate-content class).
14. Foreign cities (Pontianak, Brunei) no longer labelled official Malaysian e-Solat (25 km state-less gate, 4 tests).
15. Prayer-log day follows the user's timezone (feed + toggle), KL default.
16. Auth deep link survives the onboarding hop for first-time users.

### Hygiene
17. 93 dead files / ~11.5k lines removed (import-graph verified; live prayer/chat/store paths re-proven).
18. 30 notification events registered with email fallback + invariant test (scans lib + webhook + dynamic names).
19. Never-registered precache SW + lying offline pill removed; offline shell exempt from boot prune.
20. Security/RLS audit: CLEAN (0 critical/high). SEO: sitemap/robots/JSON-LD/AdSense present. PWA manifest complete. FCM send path complete.

## Known gaps requiring live-DB or owner action (NOT shipped)

### Owner-gated (blocked externally)
- O1: Apply ops/owner-gated/2026-09-17-catalog-restore-obsidian-flagship.sql in production + republish Lovable (LIVE-VERIFIED 2026-09-17: House Jersey still published/visible, Obsidian Energy still archived/invisible — restore NOT applied. Preorder semantics preserved: NO stock invention; cart-gate + availability + quote all treat preorder as purchasable without stock).
- O2: HitPay sandbox keys for the sandbox matrix + live E2E.
- O3: FCM device delivery proof (LIVE-VERIFIED 2026-09-17: 7 tokens/5 users, 0 failures — registration recovered; push_dispatch_attempts = 0, delivery UNPROVEN).
- O4: ~~pg_cron reminder schedule~~ CLOSED LIVE 2026-09-17 — production already runs membership-reminders-daily at 0 9 * * *. DO NOT create a duplicate.
- O5: Restock least-privilege CLOSED LIVE 2026-09-17 — authenticated execute restock_order_items = FALSE, service_role = TRUE. DO NOT reapply.

### Architectural (need live-DB verification to ship safely — fix spec'd, not applied)
- A1 (P0): host-alone attendance — runScan accepts bare UUIDs, nonces minted but never persisted/verified. FIX: persist single-use expiring nonces server-side; verify in runScan; gate non-emergency paths on is_session_unlocked. Needs a migration + live QR test.
- A2 (P1): chat RLS union — broad 20260603 read/send policies OR with the narrow unlock-gated pair, so waitlisted/unpaid can read/send and cancelled-session chat is postable. FIX: redefine the broad pair onto is_session_unlocked/is_session_chat_open, or drop them. Needs a migration + live multi-user chat test (dropping policies blind risks locking out legitimate users).
- A3 (P1): stale provider cancel/past_due can overwrite a newer active (no event-time guard). Access is time-gated so paid time is safe, but status/auto-renew can mislead. FIX: parse HitPay event time → pass as _event_time → RPC ignores non-active when a newer active exists. Needs live webhook samples to map the timestamp field.
- A4 (P2): renewal reminders, grace-sweep active-row hygiene, receipt-send latch on failure, push-track atomic counters, campaign partial-failure state — all documented in audit reports, none user-breaking.

### Deferred product decisions (documented, not defects)
- D1: receipt artifact storage for manual membership approvals (needs migration + upload flow).
- D2: sub-scope offline SW re-enablement (push owns root scope by design).
- D3: unpaid-join seat squatting (hold-expiry policy decision).
- D4: orders/memberships list pagination past 200/100 rows; member-email order search.

## Verification summary
- tsc --noEmit: clean (every wave).
- Targeted suites: 1,821 domain tests (chat/prayer/membership/commerce/store/payment/hitpay/flex/league/tournament) + 40 SEO/locale + 18 boundary + new invariant suites — 0 failures.
- Production build: green.
- NOT verifiable on this PC: browser hydration (Lovable dev-server client-entry quirk, local only), Playwright-in-vitest (chromium ICU env failure), live DB RLS/QR/webhook paths (no service key, no devices).

## Skills used
None of the named ilwir-* mission skills exist on disk (verified absent); no skill invocations claimed. All work is direct evidence-backed code change with test gates.
