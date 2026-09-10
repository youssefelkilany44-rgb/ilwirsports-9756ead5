---
name: ilwir-branded-ids
description: "ILW-XXXXX branded player code — what it is, the 4 rules, how it relates to user_id and session_id"
metadata: 
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# ILWIR's three identifiers (and the rules that keep them safe)

The user worried that the `ILW-XXXXX` code shown on player cards / used for QR / used in admin lookup could collide or cause "out of nowhere" bugs. It's safe IF the 4 rules below hold.

## Three IDs, three jobs

| ID | What it is | Role |
|---|---|---|
| `user_id` (UUID) | Internal fingerprint for a person | **The true key** — every relationship (memberships, attendance, messages, RLS) joins by this |
| `session_id` (UUID) | Internal id for a session/game | Links sessions↔participants/chats/etc. |
| **`ILW-XXXXX`** | **Branded public player code** | **Display + lookup only** — player card, QR, admin search |

## The 4 rules (any one of these breaking = the "out of nowhere" risk)

1. **Unique** — DB constraint guarantees no two users share a code.
2. **Stable** — once assigned it NEVER changes (so a printed/shared QR never breaks later).
3. **1-to-1 with `user_id`** — exactly one code per person, one person per code.
4. **Display/lookup ONLY** — the database always does real joins by `user_id`, never by the ILW code. The moment something uses ILW as a *foreign key*, the system gets fragile.

## Current implementation (post-audit)

Lovable made the ILW code **derived from `user_id`** (first 8 hex chars of the UUID, uppercased) in `src/lib/athlete-stats.functions.ts → shortId()`. That auto-satisfies all 4 rules:
- Unique: `user_id` is a UUID PK so the derivation is collision-safe in the 16⁸ space.
- Stable: `user_id` never changes → ILW never changes.
- 1-to-1: deterministic function of a unique key.
- Display-only: no DB column, no FK, no join key — QR scanner does NOT read it.

This means **no separate `ilwir_id` column exists** (intentional — eliminates drift risk). Format example: `ILW-A1B2C3D4`.

## If "shorter / more memorable" comes back

The earlier code was a 5-char base36 (`ILW-MSSKI`). User liked it more cosmetically. Acceptable to change format **only if all 4 rules still hold** — and the rule that matters most is "stable forever once shown to a user". Going short = lower collision space; require a UNIQUE constraint + retry-on-conflict at generation, and confirm no external system (printed cards, shared QR images) holds the old format.

## See also

- [[ilwir-tier-forged-ascension]] — the OTHER user-identity surface (avatar ring + name shine).
- [[feedback-ilwir-workflow]] — Lovable-prompt style.
