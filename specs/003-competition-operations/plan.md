# Plan: Competition Operations

Feature: `003-competition-operations`
Source: `specs/001-connected-competition-platform/phase-9-audit.md`
Status: planning only; no implementation is included here

## 1. Grounding and constraints

The plan addresses only broken, partial, missing, duplicated, and unverified
paths recorded by the T140 audit. Existing source that was marked complete is
reused rather than replaced. The implementation team must read the exact owning
boundary before editing it, preserve RLS, and keep payment mode in sandbox.
Production migrations, scheduler activation, provider calls, live delivery, and
publishing remain owner-gated.

## 2. Workstreams

### Workstream A — season close authority and automation

1. Fix the admin route's generic SeasonRow dispatch so the season format selects
   the corresponding close server function.
2. Reuse `season-close-readiness.functions.ts` for admin, organizer, and scheduled
   entry points; do not create a second readiness taxonomy.
3. Add a server-side scheduled trigger for close/retry with a concurrency-safe
   idempotency boundary around the existing-final check and notification key.
4. Surface the tie-breaker and qualification rule from the same values used by the
   close function.

Evidence to collect: source-shape tests, a disposable database constraint/trigger
probe, authenticated admin/organizer browser checks, and a separately reported
owner-run scheduler check.

### Workstream B — tournament integrity and disputes

1. Add explicit direct-vs-playoff origin storage/wiring without changing the
   already-linked playoff season relationship.
2. Replace destructive bracket regeneration with a server-side refuse-if-present
   guard. Preserve all existing matches, scores, votes, and progression links.
3. Read the remaining progression and dispute paths before editing. Add one
   named progression boundary and one audited staff dispute-resolution boundary;
   do not infer missing behavior from route names.
4. Wire the staff UI to show the dispute lifecycle and final decision.

Evidence to collect: server tests for duplicate/concurrent generation, score
progression tests, an audited dispute fixture, and a browser staff-to-competitor
round trip.

### Workstream C — staff recovery boundary

1. Define and test a purpose-specific cancellation capability or document the
   intentional capability mapping; do not silently reuse `canSuspend`.
2. Add pre-action impact preview for each sensitive mutation, then retain the
   existing before/after audit pattern.
3. Complete the refund state machine around the provider worker, or surface a
   precise unavailable/retryable state if the owner has not supplied that worker.
4. Add reachable staff controls for every recovery accepted into this feature;
   direct database edits are not an implementation.

Evidence to collect: permission tests for every role, audit-row read-back, staff
browser checks, and an owner-gated sandbox refund cycle.

### Workstream D — notification and webhook reliability

1. Reuse the existing quiet-hours and dedupe enqueue path; do not add a second
   notification taxonomy.
2. Give automatic season-close notification a real scheduled trigger, run history,
   dedupe key, and safe retry behavior.
3. Add a staff webhook-retry action that invokes only the safe idempotent settlement
   path after the original event's HMAC/idempotency record is preserved.
4. Keep FCM/email provider failures distinct from database history success and
   expose the exact retryable reason.

Evidence to collect: source tests, database policy/index probes, a scheduler log,
a HitPay sandbox replay, and one real device notification across a Kuala Lumpur
quiet-hours boundary. Each must be reported separately.

## 3. Dependencies

```
A1 dispatch fix + A2 shared readiness
   └─> A3 scheduled close/idempotency
          └─> D2 season-close notifications
B1 origin + B2 non-destructive bracket guard
   └─> B3 progression/dispute read and implementation
C1 staff capability/preview
   └─> C2 refund/retry surface
D1 preserve enqueue path
   └─> D2 scheduler and D3 webhook retry
```

Workstream B's remaining dispute/progression read is a prerequisite to claiming
those paths complete. Workstream C's provider implementation is blocked until
the owner verifies the payments-admin worker or approves a replacement.

## 4. Verification strategy

- Source shape: focused tests assert the route dispatch, no destructive bracket
  delete path, explicit origin, permission checks, audit calls, and dedupe keys.
- Database: owner-run probes inspect constraints, policies, indexes, scheduled
  jobs, and read-back state. No local mock is a substitute.
- Browser: admin/organizer/staff flows are exercised against a deployed build;
  local renders are reported as local only.
- Provider: HitPay remains sandbox; duplicate webhook replay and refund states
  are exercised only by the owner.
- Notification: a real device/provider check separately verifies quiet hours,
  dedupe, and delivery.

## 5. Risks and decisions still required

- The audit found no scheduled season-close job. The owner must approve the
  scheduler mechanism and its operational credentials before migration work.
- `replace_completed` currently authorizes destructive bracket restart. Product
  must accept the strict refuse-twice rule in this spec before that flag is removed.
- The refund worker referenced by source was not verified. Do not claim refund
  completion until its deployed identity and read-back state are known.
- The audit did not read every organizer dispute or roster-lock path. Expand the
  audit before adding contracts for those paths.
