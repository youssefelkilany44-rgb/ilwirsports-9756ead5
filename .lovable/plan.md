## Goal

Collapse ILWIR's session access model from 3 overlapping concepts (visibility / access / approval) down to **2 orthogonal axes**: **VISIBILITY** (who discovers) and **ACCESS** (how they join). Approval becomes a derived behavior of `ACCESS = PRIVATE`, not its own setting. Update create flow, session chips, session detail copy, chat-unlock predicate, and notifications.

## Scope

### 1. Data model — `sessions` table
Treat the existing columns as the source of truth:
- `visibility` — keep, restrict to: `public | club_only | private_invite | unlisted`
- `access` — keep / add as: `open | private`  (one column; derived from current `requires_approval` + invite-only flags)
- Drop / stop reading: `requires_approval`, `approval_required`, any `approval_mode`, `invite_only` boolean used as a join gate.

Migration:
- Backfill `access`: `private` where today's session would have required approval OR was invite-only-as-gate; else `open`.
- Keep old columns NULL-tolerant for one release (don't drop yet) so older clients don't crash. Stop writing them.

### 2. Session creation (`sessions.new.tsx`)
- Delete the "APPROVAL ACCESS" sub-section entirely.
- Two segmented controls:
  - **Visibility** → Public / Club only / Private invite / Unlisted
  - **Access** → Open / Private
- Single live guidance line under the controls (4 combos, see prompt).
- Paid toggle stays independent; guidance composes ("…Upload receipt to continue.").

### 3. Chip system
Central helper `src/lib/session-chips.ts` returning ordered chips:
1. **Access** — `OPEN` (unlock, green) or `PRIVATE` (lock, emerald/gold)
2. **Payment** — Free / Paid
3. **Sport format**
4. **Skill level**
5. **Player type** (gender / open)

Remove from chip rows: "Visibility", "Invite only", duplicate lock badges. Visibility moves to a subtle secondary line inside session detail only.

Update: `PremiumSessionCard`, session detail header, sessions list rows, any other chip consumer found via grep.

### 4. Session detail UX
Player-facing state copy driven by one helper `getJoinStateCopy(session, membership)`:
- Open + free → "You'll join instantly."
- Private → "Host approval required before access unlocks."
- Paid → "Upload your payment receipt to continue."
- Approved → "You're approved. Squad chat unlocked."
- Pending → "Request sent. Waiting for host approval."
- Rejected → "Your request wasn't approved."

### 5. Chat unlock predicate (`src/lib/session-access.ts`)
Single function `canAccessSessionChat(session, membership)`:
- `access = open` & not paid → unlocked on join
- `access = open` & paid → unlocked on payment verified
- `access = private` → unlocked on `membership.status = approved` (and payment verified if paid)

Remove the old `requires_approval` branch. Update `session-unlock-matrix.test.ts` and `unlock-predicate-e2e.test.ts`.

### 6. Notifications
Add/confirm triggers (server fns invoked at the right call sites):
- request created → notify host
- approved → notify player
- rejected → notify player
- payment receipt uploaded → notify host
- chat unlocked → notify player

Reuse existing notifications table; one helper `notifySessionEvent(kind, …)`.

### 7. Tests to update
- `session-access.test.ts`, `session-access-approval.test.ts` (delete approval-specific cases, fold relevant ones into access tests)
- `session-unlock-matrix.test.ts`
- `share-url-visibility-e2e.test.ts` — only check visibility, not approval
- `session-invite-rules.test.ts`, `session-invite-flows.test.tsx` — invite is routing only
- `session-detail-cta.test.tsx` — new copy

### 8. Out of scope (this PR)
- Dropping old DB columns (do in a follow-up after one release)
- Redesigning create-flow visuals beyond the two segmented controls + guidance line
- Reworking the notifications inbox UI

## Technical notes

- Reads of `session.requires_approval` get replaced with `session.access === 'private'` everywhere.
- One central type `SessionAccess = 'open' | 'private'` in `src/lib/session-access.ts`.
- Chip helper returns `{ key, label, icon, tone }` so cards/detail render uniformly.
- All copy strings centralized in `src/lib/i18n.tsx` under a new `sessionAccess` namespace so we can translate.
- Migration uses an `UPDATE` to backfill `access`; no destructive `DROP COLUMN` yet.

## Confirmation

This is a multi-touch refactor (DB migration + ~15 files + tests). Approve and I'll implement in this order:
1. Migration + types
2. `session-access.ts` predicate + chip helper + i18n strings
3. `sessions.new.tsx` create flow
4. Chip consumers (cards, detail, list)
5. Notifications wiring
6. Tests
