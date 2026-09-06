<!--
SYNC IMPACT REPORT
Version: 1.1.0 → 1.2.0  (MINOR — five principles added, four materially expanded)
Source of amendment: ILWIR_SPEC_KIT_EXECUTIVE_SUMMARY_PHASE_ROADMAP_2026-09-01.md
  (ILWIR-SK-ROADMAP-20260901-01), plus the club-page-rebuild review of 2026-09-01.
Modified principles:
  - Principle III "RLS + Column Grants Are the Security Boundary" — expanded:
    row-level policies filter SILENTLY (no error), including through PostgREST
    embeds; public projections MUST go through the sanctioned SECURITY DEFINER RPC.
  - Principle IV "Verify With Live Evidence" — expanded: local, deployed, database,
    browser, payment, and notification behaviour are six independent claims.
  - Principle VI "Owner-Gated Actions" — expanded: the release boundary is named.
  - Principle X "No Paid Door Without a Payment Rail" — expanded: club membership and
    platform entitlement are separate products; recipient and fee MUST be disclosed.
Added sections:
  - Principle XI   — Spec Kit Phase Discipline
  - Principle XII  — One Connected Sports Identity
  - Principle XIII — ILWIR Staff Owns Official Competition
  - Principle XIV  — Mobile-First Luxury With Operational Clarity
  - Principle XV   — Honest Completion Reporting
Removed sections: none
Templates requiring updates: none present. The .specify scaffolding is still partial
  (only feature.json and memory/ exist); there is no constitution-template resolver
  script or template layer in this repo or in the skill directory, so the existing
  constitution was used as the structural base and no template layers were composed.
Deferred TODOs: none. RATIFICATION_DATE unchanged (2026-08-19).
-->

# ILWIR Sports Constitution

Non-negotiable rules for this codebase, derived from real production incidents and
from the 2026-09-01 Spec Kit phase roadmap. Each principle is testable. "MUST" is
binding; violating it is a defect.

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

For the owner-requested commerce-kernel cutover (2026-09-06), new Store orders use
`calculateCommerceQuote()` with server-resolved inputs and an immutable persisted
quote. Cart, checkout, payment request, receipt and refund basis MUST consume that
same quote. `orders_recompute_totals()` and `computeStoreOrderTotals()` remain
legacy/preview compatibility only; they must not reprice a snapshotted order.
The new contract cannot be released before its migrations and runtime proofs pass.
No component may compute a discount or total with inline arithmetic. Percentage
rounding is server-exact: `round(fixed × pct)`, never `fixed − round(fixed×(1−pct))`.
Rationale: three divergent code paths caused cart≠checkout≠server. See
`specs/006-store-commerce-operations/commerce-kernel-release.md`. The commerce
quote, resolver, writer and payment tests cover the local contract; legacy tests
remain required for unsnapshotted orders.

## Principle III — RLS + Column Grants Are the Security Boundary

The `authenticated`/`anon` roles may only SELECT the columns granted on `profiles`
(migration `20260815072840`). Selecting an ungranted column makes Postgres reject
the ENTIRE query ("permission denied for table profiles"), silently breaking every
feature on that path. You MUST NOT widen a client-side select to a revoked column;
sensitive data (`country`, `phone`, bank fields, `email`) stays server-only via
`service_role`. Enforced by `src/test/profiles-column-grants.test.ts`.

Column grants are only half the boundary, and the other half is quieter. **Row-level
policies filter silently**: a read whose rows the policy rejects returns
`{ data: [], error: null }`, so no error-based check can detect it and no mocked
unit test can see it. `public.league_teams` carries exactly one SELECT policy —
`captain_user_id = auth.uid()` (migration `20260720170000`) — so any user-client read
of that table returns only the viewer's own rows, and the same policy applies through
a PostgREST embed (`team:league_teams(...)` yields null; `!inner` drops the row
entirely). Any surface that must show rows the viewer does not own MUST read through
the sanctioned `SECURITY DEFINER` projection (`list_public_league_teams`) or
`service_role`. Widening a privacy policy to make a query work is never the fix.

## Principle IV — Verify With Live Evidence, Not Green Tests Alone

Mocked unit tests can pass while a real Supabase `.select()` projection omits a
field a component reads, or while an RLS policy empties the result entirely. Before
declaring a data-dependent change done, you MUST confirm the real data shape via a
live render or a direct probe — green tests are necessary, not sufficient.

Local behaviour, deployed behaviour, database state, browser behaviour, payment
behaviour, and notification behaviour are **six independent claims** and MUST be
evidenced separately. Proof of one is never proof of another: a passing suite and a
clean typecheck are evidence about source, not about a policy, a migration, a
published build, or a delivered push.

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

Because row-level filtering produces no error at all (Principle III), an absence of
errors is NOT sufficient grounds to render "empty". A section MUST only claim
emptiness when the viewer had the authority to see rows; otherwise it MUST render as
restricted. Rationale: a silent zero sends the reader to create data that already
exists, or to debug data that was never missing.

## Principle VI — Owner-Gated Actions

These require explicit, per-action owner approval and MUST NOT be done autonomously:
applying migrations to prod, publishing or deleting products, mass-emailing real
users, swapping HitPay live keys, and publishing/deploying the app. Approval for one
action never generalizes to the next.

**Release boundary.** No phase is complete merely because a source file exists or
local tests pass. Production database migrations, live RLS, real payment handling,
FCM delivery, scheduled jobs, and deployed browser behaviour are each reported
separately, in the vocabulary of Principle XV.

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

A feature switched off in production MUST also be switched off in the client-side
flag defaults, so the first paint in a fresh browser does not advertise as live a
feature the server will immediately withdraw.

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

**Club membership and ILWIR platform entitlement are separate products** and MUST be
presented as such. On any paid surface the user MUST be able to tell who receives the
money (ILWIR or the club), what the payment unlocks, what platform fee applies, and
how to cancel or request a refund. Clubs are community-first and free by default: a
paid club flow MUST NOT appear unless that club has explicitly configured a paid
membership product.

Rationale: "a paid thing that cannot be paid" is a recurring bug class here; it
takes real intent from users into a route that has no recipient.

## Principle XI — Spec Kit Phase Discipline

The phase roadmap is the parent plan; each phase is an independent Spec Kit feature
with its own `spec.md`, `plan.md`, `tasks.md`, checklist, and verification gate under
`specs/<feature>/`. Work with no spec directory is exploratory and MUST NOT be
reported as phase progress.

A task MUST NOT be marked complete until its code, its tests, and the evidence its
phase requires all exist. A checked box is a claim about evidence, not about effort.
Phase numbering is the dependency order; Phases 3 and 4 may proceed in parallel only
after Phase 1 has established club identity and authority rules. Reopening a phase is
normal and expected; silently widening a phase's scope, or closing it on partial
evidence, is not. Uncommitted or prior work MUST be reconciled against the phase spec
before the next phase begins.

## Principle XII — One Connected Sports Identity

A player's club, team, division, season, match, ranking, and tournament history MUST
remain one connected identity across every surface. Losing identity, permissions,
payment state, or sporting history at a boundary between clubs, leagues, and
tournaments is a defect, not a seam.

**Affiliation MUST be claimed and approved, never inferred.** The club that organises
a league is not the club a team represents, and the two MUST NOT be equated in code,
in a query, or in a migration backfill. "Independent" is a first-class, correct answer
and MUST NOT be treated as missing data to be filled in. Affiliation freezes when a
season starts; afterwards only ILWIR staff may correct it, and the correction is
audited under Principle XIII. Public representation of an affiliation MUST respect the
privacy level of the underlying record.

Rationale: a backfill that derives identity from an adjacent relationship writes a
claim nobody made, and it cannot be cleanly reversed once it has run.

## Principle XIII — ILWIR Staff Owns Official Competition

ILWIR staff is the operator of record for official leagues, Team Leagues, and
tournaments: registration approvals, corrections, cancellations, postponements,
result voiding, force-confirmation, refunds, seeding, and notifications.

Every sensitive staff action MUST capture confirmation, a stated reason, the affected
records, the acting staff identity, a timestamp, an audit entry, and its notification
impact. Recovery from an operational failure MUST be possible through the staff
interface: a direct database edit is an escape hatch, not a feature, and any recovery
that only a database edit can perform is a missing feature to be specified.

Automated lifecycle transitions — season close, qualification, playoff generation —
MUST be idempotent. Running twice produces one set of qualifiers, one bracket, and one
notification. Whether a transition is triggered by a scheduled job, by staff, or by
both is a decision each phase MUST state explicitly rather than leave implied.
Community organizers may later receive bounded permissions, but they MUST NOT bypass
ILWIR staff governance.

## Principle XIV — Mobile-First Luxury With Operational Clarity

Primary surfaces are designed for a phone first and MUST remain scannable, accessible,
and reliable at small widths while preserving the ILWIR visual language.

Every screen MUST make four things legible without interpretation: the current status,
what happens next, what the user receives, and why an unavailable action is
unavailable. Loading, empty, unavailable, permission-denied, and failed MUST be
visually distinct states (Principle V). Premium styling MUST NOT be paid for with
contrast, tap-target size, or keyboard and screen-reader access.

## Principle XV — Honest Completion Reporting

Status MUST be reported in this vocabulary, and the term chosen MUST match the
evidence actually held:

- **VERIFIED** — direct evidence exists for the stated behaviour.
- **FIXED LOCALLY** — source and local tests prove it; deployment proof is absent.
- **UNVERIFIED** — described or partially implemented; required evidence is missing.
- **BLOCKED** — needs a specific external decision, migration, credential, or
  environment change.
- **NOT DONE** — the requirement or its evidence is still outstanding.

Every check-out MUST carry `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, and
`NOT DONE:` MUST NOT be empty — real work has friction, and an empty one is treated as
an unfinished report rather than a clean one. Counts MUST be measured, not estimated:
"456+ tests" is not a measurement. Upgrading a term without new evidence is
fabrication under Principle V.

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
VIII–X. Any change touching a table with a row-level policy MUST be checked against
Principle III, because no test in this repository can see that policy for you.

Phase gate: a Spec Kit phase closes only when Principles XI, XIV, and XV are all
satisfied for that phase — spec artifacts present, states distinct on a phone, and
status reported in the completion vocabulary with a non-empty NOT DONE. When a rule
here conflicts with convenience, the rule wins.

**Version**: 1.2.0 | **Ratified**: 2026-08-19 | **Last Amended**: 2026-09-01
