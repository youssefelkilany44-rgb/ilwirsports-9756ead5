<!--
SYNC IMPACT REPORT
Version: 1.0.0 → 1.1.0  (MINOR — three principles added, two materially expanded)
Modified principles:
  - Principle I "Git ≠ Live" — expanded: a live screenshot is evidence about the
    published build, not about `main`; defect reports MUST be re-checked against `main`.
  - Principle V "Fail Closed, No Fabrication" — expanded: a failed read MUST NOT be
    rendered as absence; empty and broken are different states.
Added sections:
  - Principle VIII — Authority Comes From the Owning Record
  - Principle IX — Shipped Means Reachable
  - Principle X — No Paid Door Without a Payment Rail
Removed sections: none
Templates requiring updates: none present (.specify scaffolding still not installed;
  no constitution-template resolver script or template layer exists in this repo or in
  the skill directory — the existing constitution was used as the structural base and
  no template layers were composed)
Deferred TODOs: none. RATIFICATION_DATE unchanged (2026-08-19).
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

The rule runs in both directions. A screenshot or browser session of the live site
is evidence about the **published build**, not about `main`. Before filing or
acting on a UI defect you MUST confirm the behaviour still exists in `main`;
otherwise the fix is a republish, not a code change. Reporting an already-fixed
defect as an open one wastes the same trust as claiming an unshipped fix is live.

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

**A failed read MUST NOT be rendered as absence.** Empty and broken are different
states and MUST reach the UI as different states. Discarding the `error` half of a
Supabase result — `const { data: rows } = await …` followed by `rows ?? []` — is a
defect, because an RLS rejection, a revoked column grant, or a network failure then
renders as a truthful-looking zero. Any fan-out of parallel queries MUST capture
each error, and the surface MUST say "couldn't load" rather than "none yet".
Rationale: a silent zero sends the reader to debug missing data that in fact exists.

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

## Principle VIII — Authority Comes From the Owning Record

Ownership and entitlement MUST resolve from the authoritative column on the owning
row — `clubs.owner_id` for a club, and the equivalent column for any other owned
entity. Membership and join tables (`club_members.role`) are enrichment: they may
add a role, they MUST NOT be the sole source of one.

A read that is empty, missing, or blocked by RLS MUST NOT silently downgrade a
user's authority. If the authoritative check cannot be evaluated, the surface MUST
show an indeterminate state, never a confident lower privilege. An owner offered
"Join free" on their own club is the canonical failure of this principle, and it is
a defect of the same severity as granting privilege the user does not have.

Rationale: deriving authority from a denormalized row makes every RLS policy and
every missing backfill a silent authorization bug.

## Principle IX — Shipped Means Reachable

A capability that exists in the database, the server functions, or a passing test
but has no reachable entry point in the product is NOT shipped, and MUST NOT be
reported as shipped. Test counts are evidence about code, not about reachability.

Navigation surfaces MUST NOT be hidden from a user who is permitted to create the
thing that is missing. Hiding an empty tab from its own owner removes the only door
to the feature. Every empty state on such a surface MUST name the next concrete
action its viewer can take, and every link MUST resolve to a route that exists.

Rationale: this codebase has repeatedly shipped working backends behind invisible
UI — dead notification deep links, a kick-off time written but never displayed, and
club surfaces that hid the very tabs where an owner creates. Each was "done" by
test count and absent for users.

## Principle X — No Paid Door Without a Payment Rail

A price, paywall, plan sheet, or paid CTA MUST NOT render for an entity that cannot
actually take money. Payability is a property of the entity, not of the presence of
rows: a directory hub is nobody's club and MUST present no paid door in any section,
including About, whatever plan rows happen to hang off it.

Before any monetized surface renders, the code MUST establish that the entity is a
real, owned, payable one and that a rail exists to receive the payment. This check
belongs at one guard the whole page derives from, not repeated per section.

Rationale: "a paid thing that cannot be paid" is a recurring bug class here; it
takes real intent from users into a route that has no recipient.

## Governance

This constitution supersedes ad-hoc practice. Amendments are made by editing this
file with a Sync Impact Report and a semantic-version bump:

- **MAJOR** — a principle is removed or redefined incompatibly.
- **MINOR** — a new principle or materially expanded guidance is added.
- **PATCH** — clarifications and wording, no semantic change.

Compliance: every store/pricing, profiles/RLS, or generative-visual change MUST be
checked against the relevant principle before it is called done, and the guard tests
named above MUST stay green. Any change touching ownership checks, an empty state on
an owner-facing surface, or a monetized surface MUST be checked against Principles
VIII–X before it is called done. When a rule here conflicts with convenience, the
rule wins.

**Version**: 1.1.0 | **Ratified**: 2026-08-19 | **Last Amended**: 2026-09-01
