---
name: ilwir-session-broadcaster
description: Zero-Drop tier-gated push/email broadcast dispatch for ILWIR Sports sessions. Use when announcing open sessions to nearby athletes — city+sport targeting with quiet hours and per-user opt-out respected.
---

# ILWIR Session Broadcaster

Dispatches session announcements through the zero-drop broadcast ladder.

## Targeting ladder (selectBroadcastTier — src/lib/session-broadcast.ts)

1. **Tier 1** — user's city AND sport match the session
2. **Tier 2** — user's city matches (any sport)
3. **No Tier 3** — the ladder FAILS CLOSED. An earlier global fallback
   ("all platform athletes") sent false "near you" claims to members in
   other states and countries; it was removed. No city match → no
   broadcast. The host keeps the public listing + manual ShareSheet.

## Hard gates baked into every dispatch

- Tier gate: Plus/Pro/Elite hosts (or platform admins) only.
- Per-user `nearby` opt-out is honored at every tier.
- KL quiet-hours window suppresses sends (default 22:00–08:00 local).
- Per-recipient frequency cap: max 3 session broadcasts per rolling 24h
  (`BROADCAST_RECIPIENT_DAY_CAP`, `applyBroadcastFrequencyCap`).
- 500-recipient cap per broadcast batch.
- Dedupe keys prevent double-notification on retry
  (`session_broadcast:<sessionId>` — retries only reach newly-eligible
  residents).

## Server entry points (src/lib/broadcasts.functions.ts)

| Fn | Purpose |
|---|---|
| `previewAudience` | dry-run count per tier BEFORE sending |
| `createBroadcast` | stage a draft broadcast |
| `sendBroadcastNow` | dispatch through enqueueNotification pipeline |

## Usage

```
User: announce the Tuesday futsal night in KL
Agent: previewAudience { sessionId } → report counts →
       createBroadcast → confirm with user → sendBroadcastNow
```

Never bypass the preview step — the owner confirms audience size first.
