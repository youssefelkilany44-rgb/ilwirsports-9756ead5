# Dynamic Per-Registration Payment & Identity System

A lot of this already exists in ILWIR (`session_participants`, `participant_payments`, `payment_messages`, `LuxuryQrPass`, `PaymentsConsole`, realtime publication, attendance audit). This plan **builds on top** of those rather than replacing them, and fills the missing pieces: per-registration **Reference IDs**, the **AI-generated payment notice + auto-opened private thread**, the **Awaiting Approval premium card**, the **approval celebration**, and tighter realtime sync on QR unlock.

## What changes

### 1. Reference ID per participation (DB)
- Add columns to `session_participants`:
  - `reference_id text unique` (format `KB-MMDD-XXXX`, sport-prefix from `sessions.sport`/title fallback, date from `sessions.starts_at`, 4-char base32 suffix)
  - `confirmed_at timestamptz null`
  - `last_payment_id uuid null` (denormalized pointer for fast UI)
- Add `reference_id text unique` to `participant_payments` (mirrors the participant's ref so the chat/audit can show it without joining).
- DB trigger `assign_participant_reference()` on INSERT generates the code with collision retry (up to 5 tries) and writes both columns. Globally unique via `UNIQUE` constraint — safe under concurrency.
- Backfill existing rows in the same migration.

### 2. Awaiting Approval premium card
- New component `src/components/sessions/AwaitingApprovalCard.tsx` — glass card, animated emerald glow, shows: ref ID, fee, submitted-at, queue position (count of pending payments ahead in same session), live status pill.
- Wired into `sessions_.$sessionId.payments.tsx` (participant view) and the existing payment thread.

### 3. AI-generated payment notice + auto-opened private thread
- New server fn `generatePaymentNotice` in `src/lib/payments-flow.functions.ts`:
  - Pulls session title, venue, starts_at, fee, host display name, participant display name, reference id directly from DB (no client input trusted).
  - Composes the message from a deterministic template (no LLM call needed — values are structured, premium copy is fixed). Optional Lovable AI polish pass behind a feature flag for variant tone.
- After successful receipt upload (existing `submitParticipantPayment` flow):
  - Auto-insert one `payment_messages` row with `kind='system'` containing the generated notice, addressed to the host.
  - Mark thread as opened so it appears in `_tabs.chats` for both parties.
  - Emit a realtime broadcast on the existing `participant_payments` channel.

### 4. Approval flow polish
- Extend the existing `approvePayment` server fn:
  - Set `session_participants.status='confirmed'`, `confirmed_at=now()`.
  - Insert a system `payment_messages` row: "Payment Approved — your QR pass is unlocked."
  - Insert a payment_audit_log row (already exists).
  - Realtime sync flows automatically via the existing publication.
- Existing `LuxuryQrPass` already gates on approval — verify the gate reads the new `confirmed_at` and ref id, and surface the ref id on the pass face.
- New `ApprovalCelebration.tsx` — emerald burst + XP preview, fired when client sees `status: pending → approved` transition on its own payment row.

### 5. Rejection / re-upload
- Existing reject path stays. Add a system message + a "Re-upload receipt" CTA inside the payment thread that re-opens the upload sheet.

### 6. Realtime
- `participant_payments`, `payment_messages`, `session_participants` are already in `supabase_realtime`. Confirm and add `session_participants` if missing. Wire the participant view to subscribe to its own row + thread, host view to all rows for the session.

## Out of scope (already shipped, not re-done)
- Payments Console host UI (`sessions_.$sessionId.payments.tsx`) — only minor additions (ref ID column, awaiting card preview).
- Attendance scanner (`sessions_.$sessionId.scan.tsx`) — already validates QR.
- Profile cache / loading skeletons / toasts — shipped previously.

## Technical notes

- DB migration is the only schema change; everything else is server fn + UI.
- Reference generation uses `crypto.getRandomValues` server-side; suffix charset excludes ambiguous chars (`0/O`, `1/I/L`).
- No new tables — reuse `payment_messages` for the AI notice and approval/rejection system messages (`kind='system'` already supported).
- No client trust: every server fn re-derives the ref ID, fee, and host from the DB row.
- Tests: unit for reference generator (format + collision retry), integration for `generatePaymentNotice` content, integration for the approve → confirmed_at + system message + QR unlock chain.

## Migration sketch

```sql
ALTER TABLE session_participants
  ADD COLUMN reference_id text UNIQUE,
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN last_payment_id uuid;

ALTER TABLE participant_payments
  ADD COLUMN reference_id text;

CREATE FUNCTION assign_participant_reference() RETURNS trigger ...;
CREATE TRIGGER trg_assign_ref BEFORE INSERT ON session_participants ...;

-- backfill existing rows
UPDATE session_participants SET reference_id = ... WHERE reference_id IS NULL;
```

## Files touched

- new: `supabase/migrations/<ts>_participant_reference_ids.sql`
- new: `src/components/sessions/AwaitingApprovalCard.tsx`
- new: `src/components/sessions/ApprovalCelebration.tsx`
- edit: `src/lib/payments-flow.functions.ts` (generatePaymentNotice, auto-thread, approval side-effects)
- edit: `src/components/sessions/LuxuryQrPass.tsx` (show ref ID)
- edit: `src/routes/sessions_.$sessionId.payments.tsx` (ref ID column, awaiting card, celebration trigger)
- edit: `src/routes/sessions_.$sessionId.chat.tsx` (system message rendering already exists; verify)
- new tests under `src/test/`

Approve to proceed and I'll start with the migration.
