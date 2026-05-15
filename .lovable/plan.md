# Payments Console Moderation Overhaul

A large, multi-layer change. Breaking it into 4 ship-able phases so each phase
leaves the console in a working state.

## Scope summary

Today the Payments Console only handles `pending → approved/rejected` for
receipts. The new spec adds a full moderation lifecycle (block, remove,
revoke QR), a receipt-first card layout with modal zoom, AI fraud badges,
filters for venue/uploads/blocked, and live propagation of every action to
chat access, QR validity, attendance and the user's notifications.

## Phase 1 — Data model + server actions

New columns on `session_participants`:
- `moderation_status text` enum-like: `active | blocked | removed` (default `active`).
- `moderation_reason text` nullable.
- `moderated_at timestamptz`, `moderated_by uuid`.
- Index on `(session_id, moderation_status)`.

RLS / function changes:
- Update `is_session_unlocked` so `moderation_status IN ('blocked','removed')`
  forces `false` (kills QR + chat access immediately).
- New SECURITY DEFINER fn `host_moderate_participant(_session_id, _user_id,
  _action, _reason)` that:
  - validates host
  - sets `moderation_status` (`blocked` / `removed` / `active` for unblock)
  - cancels participation (`status='removed'`) when blocking/removing
  - invalidates outstanding QR nonces (`UPDATE session_qr_nonces SET
    consumed_at = now()` for that user/session)
  - flips related `participant_payments.status` to `rejected` if blocked
  - inserts a `notifications` row with the AI-style copy from the brief
  - logs to `verification_events` (kind `moderation_action`)
- New fn `host_revoke_qr(_session_id, _user_id)` — consumes nonces only.
- New fn `host_confirm_venue_payment(_session_id, _user_id)` — flips the
  `participant_payments` row from `pending` venue to `approved`.

Server-fn wrappers in `src/lib/payments-flow.functions.ts`:
- `moderateParticipant`, `revokeQr`, `confirmVenuePayment`,
  `convertVenueToReceipt` (just resets method to `upload` so user can
  re-upload).

Realtime: add `session_participants` and `participant_payments` to the
`supabase_realtime` publication so the host console + the player's session
view both react instantly.

## Phase 2 — Receipt-forward card UI

Rebuild `PaymentRow` in `sessions_.$sessionId.payments.tsx`:
- Denser two-column layout: left = avatar + name + method + amount + upload
  time; right = receipt thumbnail (click → modal). Pay-at-venue rows show a
  "Waiting for venue confirmation" tile in the thumbnail slot.
- Status chip becomes a glowing pill with distinct token colors:
  approved=emerald, pending=gold, rejected=rose, suspicious=amber-pulse,
  blocked=neutral-muted, removed=outline.
- AI badge row from existing `receipt_flags`: `VERIFIED`,
  `NEEDS REVIEW`, `POSSIBLE DUPLICATE`, `LOW QUALITY`, `SUSPICIOUS`. Mapping
  derived from current heuristic + `tamper_flag` / `ai_flag` /
  `duplicate_hash` events already logged.
- Action bar (large touch targets, framer-motion tap feedback): Approve,
  Reject, Block, Remove Access, Revoke QR, Open Chat. Disabled states
  reflect current moderation status (e.g. Approve hidden once blocked).

New component `ReceiptModal.tsx`:
- Full-screen overlay, pinch + wheel zoom (CSS transform), download button,
  side panel with timestamp + AI scan summary (reads `receipt_flags`,
  `receipt_ocr_*`).

## Phase 3 — Filters, counters, venue tab

Replace the current `FilterTab` union with:
`all | pending | approved | rejected | blocked | suspicious | venue | uploads`.

- Live counters per tab (animated number) computed from the cached rows.
- Venue tab surfaces rows where `method='venue'` with the host actions:
  Confirm Payment, Reject Entry, Convert to Receipt, Generate QR (links to
  existing QR route once approved).
- Reuse same console for free Request-Approval sessions: when `fee_cents=0`,
  show Request rows from `session_access_requests` joined alongside, with
  Approve / Reject / Block / Revoke QR. (Wraps existing
  `decideAccessRequest` + new moderation fn.)

## Phase 4 — Live propagation + player notifications

- On any moderation action: optimistic update to row + toast with undo where
  reversible (block/remove are reversible via re-approve).
- Player side: `MySessionAccessRequestsSection` already toasts on access
  changes via realtime — extend that listener to react to
  `moderation_status` flips and surface the AI message ("Your access to
  this session has been removed by the host. Contact the host for
  clarification.") with a link back to the session page.
- QR pass component (`LuxuryQrPass.tsx` / `QrAttendancePass.tsx`) already
  refreshes nonces on a timer — add a check: if the latest nonce request
  errors with `not_unlocked`, render the revoked-state UI with the same AI
  copy.

## Files touched (estimate)

- New migration (Phase 1)
- `src/lib/payments-flow.functions.ts` — +4 server fns
- `src/lib/host-ops.functions.ts` — small additions for QR revoke
- `src/routes/sessions_.$sessionId.payments.tsx` — major rewrite of
  `PaymentRow`, filters, header counters
- New `src/components/sessions/ReceiptModal.tsx`
- New `src/components/sessions/ModerationActionBar.tsx`
- `src/components/sessions/MySessionAccessRequestsSection.tsx` — extend
  realtime listener
- `src/components/sessions/LuxuryQrPass.tsx` — revoked state
- `src/components/sessions/SessionAccessRequestsSection.tsx` — host
  Block/Revoke actions for free sessions

## Out of scope / explicit non-goals

- Real ML fraud model — AI badges keep mapping from existing heuristic +
  `verification_events` (no new model wired in).
- Gesture pinch-zoom on touch — modal will use button + wheel zoom; native
  pinch-zoom continues to work because the image is a plain `<img>`.
- Mass / bulk moderation actions (already covered separately for access
  requests; not extending here).

## Open question

Confirm before I start: "Block" and "Remove Access" — do you want them as
two separate states (blocked = can't rejoin, removed = soft kick that lets
them re-request)? The plan above models them that way. If you want them
identical, I'll collapse to a single `blocked` state and just label the
button differently.
