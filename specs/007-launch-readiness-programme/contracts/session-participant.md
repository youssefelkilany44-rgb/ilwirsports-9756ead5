# Contract — Host, participant and chip states

The contract FR-010 through FR-016 are measured against.

## C1 — The host is not a participant

| # | Clause | Negative control |
|---|---|---|
| 1 | The host never appears in the participant roster | A host who is also playing still appears **once**, as Host — never twice |
| 2 | The host shows a distinct Host indicator stating whether they are playing | |
| 3 | When the session's include-host setting excludes them, the host is not counted in participant totals | Flip the setting and assert the count changes by exactly one |

## C2 — Chip states are exact per session type

| Session type | Permitted states |
|---|---|
| Free | joined · checked-in · no-show |
| Paid | a payment state **and** an attendance state, both shown |
| Pay-at-venue | pending or confirmed, **and** an attendance state |

A chip whose state has no corresponding record is a defect. Read the row, assert the
chip; do not infer the chip from the chip.

## C3 — Host actions

Message · mark attended · mark no-show · remove · view profile.

Each mutating action:
1. writes its change,
2. writes an audit record naming the actor,
3. survives a full page reload,
4. is refused for a non-host, **proven from the denied side**.

Marking a no-show after a confirmation carries a Discipline consequence — recorded, not
publicly shamed.

## C4 — Attendance escalation

`In` · `Late` · `Out`, an arrival-time prompt, a T-60 confirmation, and waitlist backfill
when a player taps `Out`.

Escalation reaches only silent players, respects quiet hours and notification caps, and
**stops at messaging**. Player-facing outbound calling is deferred past launch by owner
decision (spec §8); existing admin-side controls remain, and no player-facing call path
is in scope.

## C5 — Idempotency

Every action in C3 and C4 is run **twice** and the second run asserted a no-op. Waitlist
backfill must not promote two players into one slot. This is the only way this bug class
surfaces.
