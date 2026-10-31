# Contract: Duplicate-Safe Session Creation

## Owner and scope

- UI: `src/routes/sessions.new.tsx` and existing `CompletionScene`.
- Authority: existing `createSession` → `createSessionCore` path.
- Secondary setup: existing lineup, host-seat, recurrence, and WhatsApp paths.

No new create endpoint or retry worker is introduced.

## Submission contract

1. The existing submit guard permits one in-flight attempt.
2. Optimistic rows/IDs may support presentation and cache state only.
3. The completion scene remains pending until the original request returns.
4. Navigation occurs only when the response supplies a valid persisted UUID.

```text
temporary optimistic ID ≠ session route parameter
persisted UUID + original request success = eligible session destination
```

## Delayed/unknown outcome contract

After a UI-only delay with the original request unsettled, the host sees a distinct state that says, in substance:

- creation is taking longer than expected;
- the session may still be created;
- do not submit again;
- the draft is preserved.

Available actions:

| Action | Effect | Forbidden effect |
|---|---|---|
| Keep waiting | Returns to pending presentation while the same promise remains active | No new create call |
| Check my sessions | Opens the existing session-list destination with draft retained | No claim that creation failed or succeeded |

A later success from the original request wins over the delayed prompt and opens the one persisted session. A definite server refusal returns to editable failure handling. A timeout/network/lost-response error remains unknown and must not invite immediate duplicate creation.

## Secondary setup contract

Once the session row exists:

- lineup/save, host-seat, recurrence, or share failures are reported as secondary outcomes;
- the host is not told the session does not exist;
- no rollback claim is made unless a real transaction guarantees it;
- the persisted session remains reachable.

## Negative controls

- Delay response beyond the recovery threshold: exactly one create call; recovery appears.
- Continue waiting, then resolve: exactly one create call; one UUID destination.
- Lose response after server commit: no automatic retry; safe existing-session recovery remains.
- Resolve with `optimistic-*` or malformed ID: no session-detail navigation.
- Double-click/tap: existing guard admits one attempt.
- Secondary lineup failure after create success: session remains created and reachable.

## Evidence split

Component tests prove request count/state/navigation locally. Real duplicate prevention after an ambiguous server commit requires an integration fixture; production behaviour requires the exact deployed SHA and remains unproven until separately exercised.
