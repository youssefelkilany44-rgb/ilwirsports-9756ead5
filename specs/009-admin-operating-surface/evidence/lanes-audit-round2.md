# Lanes audit — round 2 (A3 second pass, 2026-09-03)

Scope: both adjacent lanes' `evidence/` directories, re-audited with a
systematic hash comparison plus per-row provenance greps. Round 1 findings
(claims-audit.md above) stand; this file adds what that pass missed.

## F1 — The two lanes share ONE evidence set (all files byte-identical)

All 6 markdown files in `ilwir-a1-customer/evidence/` that also exist in
`ilwir-a2-admin/evidence/` are byte-identical (SHA-256 equal):

- club-creation.md
- club-tabs.md
- customer-five-state-matrix.md
- discount-messaging-audit.md
- guest-store-journey.md
- mobile-rtl-a11y-375px.md

Two lanes reporting the same bytes is one measurement wearing two hats.
Whatever confidence "both lanes verified it" suggested is halved. Under the
T032 rule (evidence/README.md), the second lane must cite, not copy.

## F2 — "proven" rows whose evidence names a LOCAL HEAD SHA

`club-tabs.md:24` and `club-tabs.md:26` (identical in both lanes) mark rows
**proven** while their evidence text says "In local HEAD `17fec3338`" /
"Local HEAD `17fec3338` renders …". `17fec3338` is a git commit
("fix(customer): implement D04 action tier landmarks …") — a local build,
not the published site. Round 1 flagged row 24 as contradictory; row 26 has
the same defect. Verdicts must read `local-head`, not `proven`.

## F3 — "proven" rows whose evidence is a unit test or jsdom render

`guest-store-journey.md:18,20,24` (identical in both lanes): wishlist guest
flow ("Tested in `src/test/wishlist-button-guest-journey.test.tsx`"),
variant→cart mapping ("Verified via unit tests"), SSR sanitizer (evidence
cites `ssr-error-sanitizer.test.ts (15/15)` alongside a real-Chrome
observation). Mixed evidence is fine when the row is honest about which part
carries the verdict — these rows say **proven** where the test file is the
only reproducible backing. Round 1 flagged S-C05/S-C07; S-C11 added here.

## F4 — The `fb4abd437` SHA claim cannot be reconciled

Three evidence files (guest-store-journey.md, mobile-rtl-a11y-375px.md,
customer-five-state-matrix.md — identical in both lanes) state
"Deployed Production SHA: `fb4abd437` (reported by /version.json in real
Chrome)". This lane measured `/version.json` repeatedly across 2026-09-02/03:
`2a84ec89c` (early), then `ca24b534b` (later, after an observed republish).
`fb4abd437` was never observed. Either production ran a build this lane
never saw (possible), or the SHA was recorded from the task brief rather
than measured (the exact failure this lane exists to catch). Unresolvable
post-hoc; the operative number for this lane's evidence is **ca24b534b**.

## F5 — Checkout claim overreach

`customer-five-state-matrix.md` row `/checkout/guest` marks the HitPay leg
"proven" ("Passes valid guest token to HitPay sandbox gateway"). Completing
a sandbox payment requires the payment step to execute; the row's evidence
describes the redirect handoff only. Redirect-observed ≠ payment-proven;
verdict should be `partial (redirect observed)`.

## What checked out (credit where due)

- `/club/kuala-lumpur-football-club` (SEO landing route `$locale.club.$slug`)
  genuinely resolves on production with the club name rendered — round 1's
  suspicion was wrong; verified 200 + name-in-DOM this pass.
- `customer-five-state-matrix.md` wishlist "Link invalid" sanitisation probe
  is well-constructed (negative-control scan for Zod markers) — real
  evidence, assuming the Chrome session was live as described.
- A2's HANDOFF "Not Done" section is exemplary hedging and needs no change.

## Rule this audit produced

See `evidence/README.md` (T032): one file/one owner, citation not
duplication, byte-identical-across-lanes = defect, `runtime or labelled`,
`SHA or UNKNOWN`, contradictions re-measured.
