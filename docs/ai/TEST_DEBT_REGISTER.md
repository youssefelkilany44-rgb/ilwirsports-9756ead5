# TEST DEBT REGISTER — ILWIR Sports

Every skipped or environment-gated test in the suite, with an owner, a reason,
and the exit condition that retires the debt. No anonymous permanent debt:
each row names what un-skips it. Generated 2026-09-19 from a full-suite skip
audit (172 skipped at the time). Counts drift as suites change — re-audit when
the skipped total moves by more than 10.

Legend — classification:
- LIVE_ONLY: needs live Postgres / docker / device / provider keys; cannot run in unit CI.
- STALE: asserts pre-refactor behavior; needs a rewrite to the current contract, not a re-run.
- ENV: needs a specific runtime (service worker, OOM conditions, realtime socket).
- PROVISIONAL: classified from the skip title/annotation only; needs a domain
  owner to confirm before anyone rewrites or deletes.

## 1. Docker-gated server proofs (LIVE_ONLY)

These suites detect `docker info` and SKIP loudly when no daemon exists — they
never fake-pass. They prove money-critical behavior against real Postgres.

| File | Skipped tests | Exit condition |
|---|---|---|
| `hitpay-webhook-paid-order.test.ts` | paid-transition proofs (`[hitpay-paid] SKIP`) | Run in CI/with docker daemon; asserts paid |
| `hitpay-webhook-idempotency-sandbox.test.ts` | idempotency proofs | Same |
| `hitpay-webhook-cas-hardening.test.ts` (subset) | 23505/server proofs (`[hitpay-23505] SKIP`) | Same |
| Owner: payments engineer. Reason: unit mocks cannot prove CAS/ledger behavior. |

## 2. Un-skipped 2026-09-19 (debt retired)

| File | What changed |
|---|---|
| `orders-notifications-skeleton.test.ts` | Notifications skeleton assertion un-skipped after `NotificationListSkeleton` was restored and wired into `src/routes/notifications.tsx`. 3/3 green. |

## 3. Stale contract suites (STALE — rewrite, do not re-run)

| File | Skips | Note |
|---|---|---|
| `store-tab-integration.test.tsx` | 7 `describe.skip` (integration, a11y, analytics, keyboard, retry, payload, visual) | Annotated in-source: "STALE: asserts pre-refactor behavior — rewrite to the new contract." Exit: rewrite against current Store tab, then un-skip one describe at a time. Owner: storefront engineer. |
| `session-invite-flows.test.tsx` | 4 `describe.skip` (resend, host gating, realtime filter, redemption mapping) | PROVISIONAL: invite flow assertions predate current invite implementation. Exit: verify against current `SessionInvitesSection`, rewrite or delete. Owner: sessions engineer. |
| `session-invite-revoke-flows.test.tsx` | 3 `describe.skip` (revoke, server authz, E2E resend) | Same as above. |
| `session-detail-cta.test.tsx` | 1 `describe.skip` (primary CTA label) | PROVISIONAL. Exit: verify CTA contract, rewrite or delete. |
| `session-detail-hook-order.test.tsx` | 1 `describe.skip` (hook-order regression) | PROVISIONAL. Exit: verify hook order still a risk, rewrite or delete. |
| `home-feed.test.ts` | 1 `describe.skip` (normalizeHomeFeed) | PROVISIONAL. Exit: verify helper still exists, rewrite or delete. |
| `attach-venue-badges.test.ts` | 1 `describe.skip` (session list wiring) | PROVISIONAL. Exit: verify badge wiring, rewrite or delete. |
| `venue-badge-social-proof-render.test.tsx` | 2 `it.skip` (chip render, route render) | PROVISIONAL. Exit: verify badge components, rewrite or delete. |
| `start-matching-cta.test.tsx` | 5 `it.skip` (navigation, params, propagation) | PROVISIONAL. Exit: verify CTA routing, rewrite or delete. |
| `dynamic-import-recovery.test.ts` | 3 `describe.skip` (counter screen, reporting, a11y) | PROVISIONAL: chunk-recovery UX assertions. Exit: verify recovery UX, rewrite or delete. |
| `tap-lock-checkout-wizard-cart.test.ts` | 1 `describe.skip` (tap-lock wiring) | PROVISIONAL. Exit: verify tap-lock still exists, rewrite or delete. |
| `use-presence-heartbeat.test.tsx` | 1 `describe.skip` | PROVISIONAL (realtime heartbeat; may belong in LIVE_ONLY). Exit: confirm. |
| `session-access-realtime.test.tsx` | 1 `it.skip` (realtime refetch) | PROVISIONAL, likely LIVE_ONLY (needs realtime socket). Exit: confirm. |

## 4. Environment-specific (ENV)

| File | Skips | Exit condition |
|---|---|---|
| `firebase-messaging-sw.test.ts` | 1 `describe.skip` (SW error reporting) | Needs service-worker runtime. Exit: run in browser/E2E harness. Owner: platform engineer. |
| `p0-hardening-observability.test.ts` | 5 `describe.skip` (FCM getToken, image OOM, dynamic-import double-failure, firebase SW, admin observability) | Each needs its failure environment (FCM, OOM, SW). Exit: per-item harness or explicit wont-fix with reason. Owner: platform engineer. |
| `image-compress.test.ts` | 1 `describe.skip` (size gate) | PROVISIONAL: likely needs canvas/blob environment. Exit: confirm. |
| `p0-hardening.test.ts` | 1 `it.skip` (media upload sanity import) | PROVISIONAL. Exit: confirm module path, un-skip or delete. |
| `personal-motivation-fallback.test.tsx` | 1 `it.skip` (unauthenticated fallback) | PROVISIONAL. Exit: verify fallback contract, un-skip or delete. |

## 5. Behavioral skips needing contract confirmation (PROVISIONAL)

| File | Skips | Note |
|---|---|---|
| `api-error-handling.test.ts` | 2 `it.skip` (500 retry, offline retry + toast) | Retry/toast contract. Exit: verify retry policy, un-skip or delete. Owner: frontend engineer. |
| `auth-flow.test.ts` | 1 `it.skip` (non-auth 500, no redirect) | Auth-guard boundary. Exit: verify, un-skip or delete. |
| `clubs-feed-skeleton-no-spinner.test.ts` | 1 `it.skip` (skeleton shape) | Same class as the retired notifications skip — likely un-skippable after checking the clubs feed. Exit: check, un-skip or delete. |
| `home-feed-timeout-retry.test.ts` | 1 `it.skip` (no skeleton after resolve) | Exit: verify, un-skip or delete. |
| `onboarding-started.test.ts` | 1 `it.skip` (per-tab duplicate guard) | Exit: verify, un-skip or delete. |
| `skeletons-reduced-motion-virtualization.test.ts` | 2 `it.skip` (Shimmer useReducedMotion branch; notifications AuthLapseEmpty branch) | Shimmer branch: verify shared component honors reduced motion, then un-skip or encode the actual mechanism. AuthLapseEmpty: route uses `beforeLoad: requireAuthClient`, so no in-route branch exists — likely delete with note. Owner: frontend engineer. |

## 6. Flaky / ordering-dependent (watch list, not debt)

| Test | Evidence | Action |
|---|---|---|
| `eslint-console-rule.test.ts` → "regular component reports both warnings" | Failed once in a 500s parallel full run; passes standalone repeatedly (13/13). No code path connects recent changes to ESLint evaluation; the run coincided with critical disk pressure. | Classify FLAKY/ENVIRONMENT_ONLY. Re-verify in the next two full runs; if it recurs, isolate (fresh ESLint instance per case, or split file). Owner: release engineer. |

## Rules for this file

1. Un-skipping requires the test to pass, not the skip to be deleted.
2. Deleting a skipped test requires quoting what replaced its coverage, or an
   explicit wont-fix with a product reason — never silence.
3. Re-audit when the skipped total moves by more than 10 in either direction.
