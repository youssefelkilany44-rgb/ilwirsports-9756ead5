# Audit verdict: A2's f6f7eafe4 ephemeral-Postgres fix (A3 proof lane, 2026-09-04)

Commit: `f6f7eafe4` "genuine ephemeral-Postgres 23505…" (Autopilot Bot).
Scope of this audit: T033 (server-raised 23505), T034 (drop-constraint
control), container orchestration, readiness flake. Executed, not reviewed.

## Method (same as the T033/T034 absence audit)

The fixed test file was checked out to a THROWAWAY COPY
(`src/test/__a3-verify-23505-tmp.test.ts`, deleted after) inside this
worktree and run with vitest 7 times total across three states:
(a) unmodified, (b) constraint stripped from DDL, (c) constraint stripped +
setup guard neutered. All runs against real `postgres:16-alpine` containers
the suite provisions itself. Scratch containers verified absent afterwards.

## Findings

1. **It genuinely starts a real Postgres.** Observed repeatedly: `docker
   exec ilwir-hitpay-23505-<pid> psql` reaching a live server process. No
   simulation remains in the idempotency path; the `{ code: "23505" }` value
   is mapped from the server's `VERBOSITY=verbose` output, not authored.
2. **Unmodified file: 5/5 pass** — T033 observes a server-raised 23505 on
   duplicate `(payment_request_id, event_type)`; T034 drops the constraint
   on its scratch table and observes acceptance; handler idempotency +
   both HMAC negative controls pass.
3. **Constraint-sensitivity proven (meta-control):** with the UNIQUE clause
   stripped from the DDL (guard neutered to isolate T033), T033 FAILS
   (`expected null not to be null` — no server 23505) and the handler test
   FAILS (`expected 'ok' to be 'duplicate ignored'` — the duplicate
   processes). The suite cannot pass without the constraint. This is the
   property the JS simulation could never have.
4. **Guard design is sound:** setup queries `information_schema` for the
   UNIQUE constraint and throws if absent — a silently unconstrained table
   fails the file in beforeAll instead of passing vacuously.
5. **NEW FINDING — flaky readiness (file against the fix):** 2 of 7 runs
   failed in beforeAll with `FATAL: the database system is starting up`.
   The readiness check is a single-shot `pg_isready`/exec without a retry
   loop, and it loses the container-startup race intermittently. On CI this
   is a random red. Required: retry-with-timeout around readiness
   (e.g. up to 30s), not a longer single sleep.

## Ruling

T033/T034 as fixed are GENUINE database proof — the strongest verification
in this session. The T033 task row may be closed. One follow-up owed by the
owning lane: fix the readiness retry. The T033/T034 audit file from the
previous round stays as the record of what was there before; this file
records what is there now.

No product code changed. No scratch state left behind (container removed,
temp copy deleted).
