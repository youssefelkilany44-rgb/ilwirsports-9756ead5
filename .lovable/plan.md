## Batch 1C — Scope & Slices

Batch 1C spans three independent areas. To avoid the credit-burning "closeout without evidence" pattern of prior batches, each area ships as its own slice with a decision table before any UI/DB change.

---

### Slice 1C-A — Prayer-context foundation on venue location

Goal: Let `getVenueLocationReadiness === "confirmed_coordinates"` unlock a prayer-window context strip on venue/session surfaces, without introducing mosque search, Qibla, or Prayer batch work.

Reads (evidence pass, no edits):
- `src/lib/venue-model.ts` — reuse readiness, no changes.
- `src/lib/prayer/*` and any existing `prayer_logs` / `user_deen_settings` usage.
- `PremiumSessionMap.tsx` weather/time formatting to identify a shared time-context slot.
- Existing prayer window computation (if any); otherwise use a deterministic passthrough of user-entered prayer method (no new provider).

Decision table (produced before edits):
| Input | Source | Requirement met? | Verdict |
| Session start | `session.start_at` | ✅ | keep |
| Venue coords | readiness | ✅ | required |
| Venue timezone | Open-Meteo `timezone=auto` already resolves | ✅ | reuse |
| Prayer method | `user_deen_settings` (existing table, 15 cols) | verify column names | conditional |
| Next prayer around session start | derive deterministically from method+coords+time | proven library or hide | conditional |

Ship only what has a proven source. If no server-side prayer helper exists, HIDE the strip rather than fabricate one. Explicit non-goals: no mosque tile, no Qibla arrow, no push scheduling.

---

### Slice 1C-B — Tier / entitlement source-truth inventory (read-only)

Goal: produce a single inventory of every gate string in the app so later slices can safely enforce tiers without regressing accepted features.

Reads only, no edits this slice:
- `memberships`, `membership_tiers`, `membership_billing_events`, `membership_billing_intents`
- `src/lib/entitlements*`, any `hasTier`, `isPremium`, `hasEntitlement`, `feature_flags`
- Server fns wrapped in tier gates.

Deliverable: a markdown table committed to `docs/entitlements-inventory.md` with one row per gate — source, tier required, table backing, current UI treatment, honest/misleading verdict. No behavioral change. This is the tier equivalent of Slice 4's metric-truth table.

---

### Slice 1C-C — Player/host session growth moments

Goal: implement 2 narrow, source-backed growth moments without payments, notifications, XP, or ACL changes.

Two moments, each with a proven event source:
1. **Player: first-join celebration** — trigger when `session_participants` insert transitions user from 0 → 1 lifetime join (query, not a stored flag). Inline card, dismissible, no push.
2. **Host: first-fill celebration** — trigger when a hosted session reaches `max_players` for the first time (compare `session_participants` count vs `sessions.max_players`). Inline card on host overview.

Both use existing tables. No new columns, no new tables, no notification writes.

Explicit non-goals: no XP grant, no achievement unlock, no email, no push, no share-sheet.

---

### Order & stop points

1. 1C-A evidence pass → decision → minimal ship or hide.
2. 1C-B inventory doc only.
3. 1C-C ship both moments.

After each slice: typecheck proof + source-referenced report. Stop at the end of 1C-C; do not auto-continue to 1D.

### Do-not-regress carryover from B1B-B2

Active roster label, Directions external-only, `place_id` Draft-only, safe-area matrix, VenueLiveMapCard privacy threshold (≥3 rostered), removed popularity chips, Open-Meteo forecast wording. Any 1C edit that touches these files must preserve them.
