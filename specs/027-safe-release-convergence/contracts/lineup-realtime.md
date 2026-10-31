# Contract: Bench Capacity and Live Session Lineups

## Bench write contract

### Existing server function

`saveSessionLineupSettings` accepts its current strict input plus:

```ts
bench_per_team?: number // integer, 0..99
```

Existing fields and authorization are unchanged. The value is passed through `saveLineupSettings`, which builds:

```ts
position_limits = {
  ...formationSlotsCapOne,
  SUB: bench_per_team ?? defaultLimits(formation, session.capacity, teamCount).subCap,
}
```

The server then calls the existing `host_set_lineup_settings` RPC. No direct table write is added.

### Creation and edit UI

`TeamsLineupStep` owns the shared bench control and payload for both creation and post-creation editing.

- Football and Futsal only, where lineups are supported.
- Label states “Bench players per team”.
- Copy explains that bench capacity does not increase total session join capacity.
- The displayed default comes from current derived/saved limits; an explicit host choice is sent as `bench_per_team`.
- Editing names, formation, team count, or enabled state must not silently reset an existing explicit bench choice.
- A host who wants more seated players than total join capacity must change session capacity separately; the UI must not imply otherwise.

### Atomic invariants

- `0 <= active SUB players per team <= SUB capacity` after every accepted claim/move/settings change.
- Reduction below active substitutes plus formation-displaced players fails with the existing `SUB_CAP_FULL` family of errors.
- No reduction silently removes or reassigns a player.
- Host/admin authorization, session status, team count, formation, and join-capacity rules remain enforced by the existing paths.

## MCP contract

`host_set_lineup` accepts optional `bench_per_team` with the same bounds. Its preview includes current/proposed bench capacity and any player-move impact. The argument and relevant lineup state are included in the confirmation fingerprint. Confirmation calls the same `saveLineupSettings` function as the browser.

## Realtime read contract

### Signed-in session detail

Subscribe to:

- `session_participants`: `INSERT`, `UPDATE`, `DELETE` (`event: "*"`);
- `session_lineup_spots`: all events;
- `session_lineup_settings`: all events;
- existing payment/access/session subscriptions unchanged except for the participant event widening.

On relevant changes invalidate:

- `["session", sessionId]` and existing attendance keys as appropriate;
- `["session-lineup", sessionId]`, which matches every viewer-specific lineup key without merging their data.

Do not construct member/private roster state from arbitrary realtime payload fields. Refetch through the existing authorized server functions.

### Public lineup viewer

Where realtime authorization permits an anonymous public viewer, a lineup-only subscription may invalidate that viewer’s public lineup query. It must not reuse private payloads, member query data, attendance keys, or private access requests. If anonymous realtime authorization is unavailable, record that exact limitation rather than widening RLS.

### Recovery

- On every `SUBSCRIBED` status, reconcile session and lineup queries to cover events missed before subscription.
- On document visibility return, reconcile the same prefixes.
- Preserve safe teardown and avoid duplicate channels under StrictMode.
- A realtime failure leaves last-known-good data plus normal error/retry behaviour; it must not render a false empty roster.
- No claim is made for offline, force-closed, or OS-suspended delivery.

## Acceptance controls

1. Set three bench seats per team in a Football/Futsal fixture whose join capacity can hold the desired starters and substitutes; all views and share text show three.
2. With two substitutes seated, reduce the cap below the required count: refusal and unchanged spots/settings.
3. Race a reduction against a final-seat claim: the RPC permits only a state satisfying the cap.
4. From a second account, join, leave, claim, release, move, and change settings: the first open view updates without manual refresh.
5. Drop/reconnect delivery and return from a hidden document: reconciliation restores authoritative state.
6. Denied viewer/action: no private payload, unauthorized write, or confident false empty state.

Local mocked events prove invalidation wiring only. Realtime publication, RLS, and two-account delivery require live/deployed evidence.
