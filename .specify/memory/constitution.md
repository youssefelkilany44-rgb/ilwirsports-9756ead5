<!--
SYNC IMPACT REPORT
Version: (none) → 1.0.0  (initial ratification)
Modified principles: n/a (first version)
Added sections: Principles I–VII; Governance
Removed sections: none
Templates requiring updates: none present (.specify scaffolding not installed;
  spec-kit plan/tasks templates absent — no downstream template edits needed)
Deferred TODOs: RATIFICATION_DATE set to first-authored date 2026-08-19
-->

# ILWIR Sports Constitution

Non-negotiable rules for this codebase, derived from real production incidents.
Each principle is testable. "MUST" is binding; violating it is a defect.

## Principle I — Git ≠ Live

A pushed commit does NOT reach customers. `ilwirsports.app` runs the last
**published** Lovable build, and database migrations are applied by hand by the
owner. Every status report MUST name which state a change is in: **"in main"**
vs **"live for customers"**. You MUST NOT claim a fix is live for users on the
strength of a push alone. Owner republish + (where relevant) hand-applied
migration is what makes a change real.

## Principle II — One Pricing Formula

The order total is defined once by the `orders_recompute_totals()` DB trigger and
mirrored exactly by `computeStoreOrderTotals()` in `src/lib/store-pricing.ts`.
Cart, checkout, and server MUST all derive their displayed total from that helper.
No component may compute a discount or total with inline arithmetic. Percentage
rounding is server-exact: `round(fixed × pct)`, never `fixed − round(fixed×(1−pct))`.
Rationale: three divergent code paths caused cart≠checkout≠server. See
`docs/PRICING_CONSTITUTION.md`. Enforced by `src/test/store-order-totals.test.ts`.

## Principle III — RLS + Column Grants Are the Security Boundary

The `authenticated`/`anon` roles may only SELECT the columns granted on `profiles`
(migration `20260815072840`). Selecting an ungranted column makes Postgres reject
the ENTIRE query ("permission denied for table profiles"), silently breaking every
feature on that path. You MUST NOT widen a client-side select to a revoked column;
sensitive data (`country`, `phone`, bank fields, `email`) stays server-only via
`service_role`. Enforced by `src/test/profiles-column-grants.test.ts`.

## Principle IV — Verify With Live Evidence, Not Green Tests Alone

Mocked unit tests can pass while a real Supabase `.select()` projection omits a
field a component reads. Before declaring a data-dependent change done, you MUST
confirm the real data shape via a live render or a direct probe — green tests are
necessary, not sufficient.

## Principle V — Fail Closed, No Fabrication

Features MUST degrade gracefully to safe defaults, and server functions MUST return
precise machine-readable reason codes (e.g. `fcm_not_configured`,
`no_devices_registered`, `fcm_send_failed`). You MUST NOT invent data, numbers, or
production proof. "Documented" ≠ "working"; prove it or label it UNVERIFIED.

## Principle VI — Owner-Gated Actions

These require explicit, per-action owner approval and MUST NOT be done autonomously:
applying migrations to prod, publishing or deleting products, mass-emailing real
users, swapping HitPay live keys, and publishing/deploying the app. Approval for one
action never generalizes to the next.

## Principle VII — Modesty + Brand Lock

Every generative sports visual MUST show full-length compression tights fully
covering the knees under shorts. No commentary/slogan-lock violations. ILWIR crest,
kit, and sponsor rules follow the brand guardian. Sacred/Arabic content (Little
Egypt Shop) is never altered or regenerated.

## Governance

This constitution supersedes ad-hoc practice. Amendments are made by editing this
file with a Sync Impact Report and a semantic-version bump:

- **MAJOR** — a principle is removed or redefined incompatibly.
- **MINOR** — a new principle or materially expanded guidance is added.
- **PATCH** — clarifications and wording, no semantic change.

Compliance: every store/pricing, profiles/RLS, or generative-visual change MUST be
checked against the relevant principle before it is called done, and the guard tests
named above MUST stay green. When a rule here conflicts with convenience, the rule wins.

**Version**: 1.0.0 | **Ratified**: 2026-08-19 | **Last Amended**: 2026-08-19
