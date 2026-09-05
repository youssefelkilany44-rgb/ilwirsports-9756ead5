# S-Z25 per-file verdicts — all 281 source-text-reading tests (r16 base)

Date: 2026-09-06 (r16). Classifier: `hermes-verify-sz25-v4.py` (static;
tracks `const V = ...readFileSync` names into `expect(V)` tails).
Counts: total 281 → v0: 5, v1: 40, v2: 21, v3: 62, v4: 3, v5: 93, v6: 57.

Classes: 1 = presence pin, coupling unknown → render-test candidate.
2 = long literal (≥50ch), no whitespace collapse → wrap hazard.
3 = regex shape pin → brittle to refactor/inlining/stronger guards.
4 = table/union pin → fine as source-text. 5 = sweep/inventory → keep.
6 = migration/workflow/spec/config → out of scope. 0 = asserts on derived
slices, not raw content (the GOOD pattern — e.g. order-transitions slices to
the function body first); keep.

## v1 — render-test candidates (40)

admin-store-five-states, all-mcp-tools-registered, article-kind-readiness,
ask-ilwir-intent, blog-guides-and-byline, club-about-pillars,
club-discovery, club-ia-participation, club-sections,
compete-gateway-mobile-fit, confirm-flex-match-repair,
customer-store-five-states, deep-link-tester-refusal, feature-flag-defaults,
hitpay-webhook-contract, hitpay-webhook-retry, intro-splash-scope,
low-stock-badge, mcp-boundary-audit, notification-failure-reasons,
notification-quiet-hours-dedupe, notifications-enqueue-contract,
notifications-parent-redirect, phone-normalizer, season-close-idempotency,
season-close-notification-contract, season-close-readiness-surface,
security-hardening-migrations, seo-orphan, seo-sitemap,
sitemap-failure-truth, squad-composition, staff-action-preview,
staff-audit-readback, staff-cancellation-permission,
staff-recovery-reachability, staff-refund-state, store-notify-best-effort,
tap-target-a11y, tournament-dispute-audit. (Full rows in classifier output.)
Priority: the five-states suites (46 + 23 pins), hitpay-webhook-contract,
customer-facing copy pins (club-*, seo-*).

## v2 — wrap hazards (21)

admin-adsense-serving-states, club-actions-grouping, club-announcements-new,
club-edit-persistence, club-join-requests-fk, flex-league-team-security,
honours-code-and-club-surfaces, honours-reward-reconciliation,
live-join-session-slug-regression, member-checkout-discount,
product-thumb-webp, promo-code-redemption (5 long pins — worst),
referral-milestone-race, restock-on-reversal, reward-points-balance-security,
season-entry-fee-lock, session-waitlist-wire, store-promotions-spec011,
tournament-card-badges-layout, tournament-schedule,
venue-activity-notification-runtime-repair.
Fix: whitespace-collapse before matching (season-qualification-copy pattern).

## v3 — regex pins (62): replace with behavioural imports where a unit exists
(checkOrderTransition model); keep only the smallest stable token otherwise.
List in classifier output; top: weekly-mission-double-award (39),
weekly-mission-engine (30), hitpay-preflight-certification (25).

## v0/v4 — keep (8)

order-transitions, guest-checkout-promo, packing-slip-and-carriers,
role-grant-idempotent, tournament-bracket-idempotency (derived-slice
pattern); all-routes-mounted, hitpay-spec011-rail-verification,
og-cards-raster (union pins).

## v5/v6 — keep, no action (150)

93 sweeps (all-routes-mounted family, contrast, i18n, mcp-boundary shape
parts); 57 migration/workflow/spec/config readers.

## Limits (UNVERIFIED —)

v1 vs v4 split is static: a v1 file whose pins are all call-site assertions
(like admin-orders-contact:62) is already fine. Each v1 move needs the
5-minute check: does a sibling assert the call site or render? The ranking
tells you where to look, not what you will find.
