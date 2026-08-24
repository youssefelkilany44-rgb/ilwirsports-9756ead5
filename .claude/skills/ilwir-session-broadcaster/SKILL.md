---
name: ilwir-session-broadcaster
description: Zero-Drop tier-gated push/email broadcast dispatch for ILWIR Sports sessions. Use when announcing open sessions to nearby athletes — city+sport targeting with quiet hours and per-user opt-out respected.
---

# ILWIR Session Broadcaster

Dispatches session announcements through the zero-drop broadcast ladder.

## Targeting ladder (selectBroadcastTier — src/lib/session-broadcast.ts)

1. **Tier 1** — user's city AND sport match the session
2. **Tier 2** — user's city matches (any sport)
3. **Tier 3** — all platform athletes (only fetched when both city tiers empty)

## Hard gates baked into every dispatch

- Per-user `nearby` opt-out is honored at every tier.
- KL quiet-hours window suppresses sends (default 22:00–08:00 local).
- 500-recipient cap per broadcast batch.
- Dedupe keys prevent double-notification on retry.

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
