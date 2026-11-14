# Spec036 R86 / G1 / A106 — one fee authority on split-priced session cards

14 Nov 2026 MYT. This is an additive fix for the EXISTING A106 owner comment, not another screenshot ID.

## Phase A — actual source defect
- Existing PremiumSessionCard.tsx always calls SessionChips with s.fee_cents. SessionChips price builder always shows either MYR legacy flat fee or FREE even when the public query for session_split_halves yields different configured per-package cents.
- Card already renders a separate public 1H/2H/FULL price strip when tiers are present, so an opted-in card can display contradictory legacy flat MYR18 vs individual package fees. This is owner annotation #4, not a new product.
- public.session_split_halves currently contains ZERO configured sessions in production. An actual opted-in card was therefore NOT observable in live Chrome; do not force-publish a fake public match or charge real HitPay to demonstrate a tier badge.
- The public hook queries only split config (no roster/member private IDs). It distinguishes query data NULL (no opted-in config) from [] (row exists but invalid/unavailable). Existing production HitPay runtime is live; no payment write is allowed as a QA shortcut.

## Phase B — safe card-only fee presentation
- Pure helper resolveCardFeeMode: non-Football/Futsal and non-opted-in sessions retain original flat fee; while eligible config is loading, suppress legacy money chip and state checking; if pricing read fails or existing config is invalid, hide legacy price and show unavailable/confirm fee notice; opted-in valid package data hides legacy payment-group chip and renders only existing 1H/2H/FULL strip.
- No changes to global SessionChips builder, server immutable quote, fees, packages, public DB/RLS, QR, booking, payment mode, or roster. Responsive flex-wrap/accessible status, reduced-motion existing card styles remain.
- Focused regression across existing fee config/card labels + new helper: 18/18 PASS, three suites.
- Does not prove full A106 live opted-in session: source/logic only until an owner-controlled legitimate fixture exists. Flat games remain live-renderable.

## Phase C/D
- [x] A: mismatch code and production absence independently verified.
- [x] B: isolated card-only authority fix and 18/18 targeted tests.
- [ ] C: TypeScript/guard, GitHub normal PR, Lovable exact imported SHA and both-domain deployment.
- [ ] D: Real 320/375/491 full flat card positive control + read-only split-price backend fixture or owner-controlled opted-in session card; 27/27 guest smoke. No synthetic paid account/receipt or change to current staff ON flag. Mark actual opted-in card acceptance OPEN until such a fixture is available.
