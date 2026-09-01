# Spec: Competition Operations

Feature: 003-competition-operations
Status: audit-derived draft; implementation not started
Source: `specs/001-connected-competition-platform/phase-9-audit.md`
Date: 2026-09-01

## 1. Problem

Season close, tournament progression, staff recovery, and notification delivery
already have server code, but the T140 read-through found unsafe seams: the admin
season route dispatches every season to the flex close function, no season-close
scheduler was found, bracket regeneration can deliberately erase a bracket, score
disputes have no audited resolution endpoint, refund initiation does not execute a
provider refund, and failed webhook events have no staff retry action. Source-level
notification quiet-hours and dedupe exist, but their live operation is unverified.

This feature makes those operational boundaries explicit and verifiable. It does
not claim that a source function, a migration, or a green test is live evidence.

## 2. Evidence boundary

The requirements below are derived only from the read-through recorded in
`specs/001-connected-competition-platform/phase-9-audit.md`. The audit did not
read every organizer dispute or roster-lock path and did not query production,
run a scheduler, send a push, or run a payment/refund cycle. Those remain
unverified and are not silently expanded into this scope.

## 3. User stories

### US1 — Close the right season once

As a competition organizer or authorized staff member, I need a readiness-gated
close operation that selects the correct team or flex handler, can run manually or
on schedule, and produces at most one final tournament.

### US2 — Operate a tournament without destructive regeneration

As a tournament operator and competitor, I need the tournament origin and
progression to remain traceable, bracket generation to refuse a second run, and a
score dispute to end in an audited decision.

### US3 — Recover operations from the staff surface

As authorized ILWIR staff, I need sensitive actions to expose their impact before
commit, use purpose-specific permission checks, and expose refund/retry outcomes
rather than leaving recovery to an unverified worker or database client.

### US4 — Deliver and recover notifications honestly

As a competitor or staff operator, I need quiet hours and dedupe to remain in the
notification path, scheduled season-close notifications to have an actual trigger,
and failed webhook/notification work to be visible with a supported retry path.

## 4. Functional requirements

### Seasons and playoffs

- FR-003-001: The admin season action MUST dispatch team seasons to
  `closeLeagueSeason` and flex seasons to `closeFlexSeason`; a season format MUST
  never be inferred from a route's generic row component.
- FR-003-002: Manual close MUST present the readiness conditions and the same
  typed override/reason path regardless of whether it is opened from the admin
  surface or organizer console.
- FR-003-003: Scheduled close MUST invoke the same server-side readiness and
  idempotency boundary as manual close. A second trigger, concurrent trigger, or
  retry MUST return the existing final rather than create another one.
- FR-003-004: A close failure before final creation MUST leave the season
  retryable and MUST name the unmet condition or failure reason.
- FR-003-005: A published standings surface MUST show the tie-breaker order and
  qualification rule used by its close handler. If the surface is not read or
  wired, it MUST be reported unverified rather than complete.

### Tournaments

- FR-003-010: Every tournament MUST expose an explicit origin of either direct
  registration or league-playoff creation, and a playoff MUST link to its source
  season.
- FR-003-011: Bracket generation MUST refuse to run when a bracket already exists;
  no request flag may authorize deletion of an existing bracket or its scores.
- FR-003-012: Score progression MUST either advance the next match through a
  named, tested server boundary or return a precise blocked/unavailable state;
  silent omission is not acceptable.
- FR-003-013: A competitor MUST be able to submit a score dispute and authorized
  staff MUST be able to resolve it with actor, reason, before/after, timestamp,
  and audit record.

### Staff controls

- FR-003-020: Session cancellation MUST use a purpose-specific permission or an
  explicitly documented capability mapping; `canSuspend` MUST NOT be reused
  without a tested policy decision.
- FR-003-021: A sensitive staff action MUST show affected records and notification
  impact before the mutation is committed, then record staff identity, reason,
  timestamp, before/after, and audit outcome.
- FR-003-022: Refund operations MUST expose distinct requested, provider-sent,
  confirmed, failed, and retryable states. A local `pending_refund` flip alone
  MUST NOT be presented as a completed refund.
- FR-003-023: Every recovery promised by the staff interface MUST be reachable
  without a direct database edit; if it is not reachable, it MUST be marked
  missing rather than documented as a procedure.

### Notifications and automation

- FR-003-030: Notification enqueue MUST evaluate quiet hours using the recipient's
  Kuala Lumpur-default timezone and MUST retain dedupe behavior.
- FR-003-031: Scheduled season-close notifications MUST have a real trigger,
  dedupe key, observable run result, and retryable failure state.
- FR-003-032: A failed HitPay webhook MUST be visible to staff and have a retry
  action that replays only the safe settlement step after preserving HMAC,
  idempotency, and audit guarantees.
- FR-003-033: Notification, scheduler, and payment claims MUST be reported as
  separate source, database, deployed, provider, and device evidence; mocked
  tests MUST NOT be used as proof of delivery.

## 5. Non-functional requirements

- R-003-001: RLS and existing least-privilege boundaries MUST remain unchanged
  unless a task documents the exact policy and tests both owner and non-owner
  behavior.
- R-003-002: All mutations MUST be idempotent under duplicate requests and safe
  under concurrent requests.
- R-003-003: User-facing errors MUST name the unmet condition or machine-readable
  failure state and MUST NOT render a failed read as an empty state.
- R-003-004: All operational actions MUST remain owner-gated for production
  migration, provider, scheduler, and live-delivery verification.

## 6. Acceptance criteria

- AC-003-001: A team season and a flex season, opened from the admin surface,
  reach their matching close function; a repeated close returns one final.
- AC-003-002: A scheduled close and a manual close against the same season produce
  one final and one deduplicated notification event.
- AC-003-003: A second bracket-generation request is rejected without deleting
  matches or scores.
- AC-003-004: A score dispute reaches an audited staff decision and is visible in
  the staff surface.
- AC-003-005: Staff can distinguish refund requested from refund confirmed and can
  retry an eligible failure without a database client.
- AC-003-006: A failed webhook is visible, retryable, and remains idempotent when
  the same event is submitted again.
- AC-003-007: Source tests, database probes, deployed browser checks, provider
  checks, and notification device checks are reported separately.

## 7. Out of scope / explicitly unverified

- The unread `organizerResolveDispute` and every roster-lock path are not claimed
  complete by this spec; they require a separate read before implementation scope
  is widened.
- A live feature-flag value, published commit, live database constraint, HitPay
  sandbox cycle, scheduled job run, FCM delivery, and Kuala Lumpur boundary test
  require owner evidence and are not satisfied by this document.
- This feature does not redesign competition pricing, club affiliation, wizard
  drafts, playbook storage, or the existing M1-M5 migration batch.
