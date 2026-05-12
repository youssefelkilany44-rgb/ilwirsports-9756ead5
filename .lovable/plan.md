# ILWIR Build Pass: Operational Intelligence Layer

Five interlinked feature areas. Each ships behind a single migration + a focused set of server fns and components, reusing the existing emerald/gold tokens.

## 1. Post-Poll Results & Export

**DB**
- Add `closed_at timestamptz` to `session_polls`.
- View `session_poll_results` aggregating `(poll_id, option_index, votes, voter_pct)`.
- RPC `close_session_poll(_poll_id)` (host-only).

**Server fns** (`host-ops.functions.ts`)
- `getPollResults(pollId)` → options with vote counts/percentages + totals.
- `closePoll(pollId)` (host-only).
- `exportPollSummary(pollId)` returns CSV string + JSON payload (title, options, votes %, timestamps).

**UI**
- `<PollResultsCard />` in `sessions.$sessionId.host.tsx` Polls tab: animated horizontal bars (gold fill), winner crown, total voters, "Close poll" + "Export CSV" buttons.
- Participants see read-only results once `closed_at` is set.

## 2. QR Pass Anti-Screenshot Hardening

**DB**
- `session_qr_nonces (id, session_id, user_id, nonce, issued_at, expires_at, consumed_at)` — 30s TTL nonce per pass.
- `session_qr_scan_attempts (id, session_id, scanner_id, target_user_id, nonce, success, ip_hash, created_at)` for rate-limit logs.
- RPC `issue_qr_nonce(_session_id)` → returns nonce + signed payload (HMAC via pgcrypto with per-session salt). Rate-limited: max 6/min per user.
- RPC `verify_qr_scan(_session_id, _nonce, _target)` → checks nonce unconsumed, not expired, scanner is host, atomic UPDATE; returns ok/error. Logs every attempt; rejects when scanner exceeds 30 scans/min.

**UI**
- `LuxuryQrPass` polls `issue_qr_nonce` every 15s; embeds rotating watermark "user:nonce:ts" diagonal text + visible countdown ring.
- Scan route uses `verify_qr_scan` and surfaces "QR expired — ask attendee to refresh" / "Rate limit reached".

## 3. Host-Only Chat Moderation (payment thread)

**DB**
- `payment_messages`: add `hidden_at timestamptz`, `hidden_by uuid`, `hidden_reason text`.
- Update `pm read thread` policy to keep messages visible to host but masked to participant when hidden.
- New table `payment_message_reports (id, message_id, reporter_id, reason, created_at, status)`.

**Server fns** (`payments-flow.functions.ts`)
- `hidePaymentMessage(messageId, reason)` — host or admin.
- `deletePaymentMedia(messageId)` — clears `media_url` and removes object from `chat-media` bucket.
- `reportPaymentMessage(messageId, reason)` — any participant.

**UI**
- `PaymentThreadSheet`: long-press / "···" menu per message; host gets Hide/Delete media; participants get Report. Hidden messages render as collapsed "Removed by host" pill.

## 4. Cinematic Payment Stage — Approval / Rejection / Refund

**DB**
- Extend `payment_review_status` enum with `rejected`, `refund_requested`, `refunded`.
- `participant_payments`: add `rejection_reason text`, `refund_reason text`, `refunded_at timestamptz`, `refund_amount_cents int`.
- New `payment_refund_events (id, payment_id, action, actor_id, note, created_at)` audit log.

**Server fns**
- `approvePayment`, `rejectPayment(reason)`, `requestRefund(reason)` (participant), `processRefund(amount, note)` (host) — all gated by RLS / `is_session_host`.
- Each transition writes a `system` `payment_messages` entry in the thread + creates a `notifications` row.

**UI** (`CinematicPaymentStage.tsx`)
- New status timeline: `Submitted → Reviewing → Approved | Rejected → Refund Requested → Refunded`.
- States render with distinct emerald (approved), amber (review), rose (rejected/refund) auras; rejected shows reason + "Resubmit"; approved shows QR pass shortcut; refund flow exposes participant "Request refund" button (post-approval) and host "Process refund" sheet.

## 5. Realtime Host Dashboard, XP Feed, Polls

**Realtime publication**
- Already enabled on participants/payments/xp/polls; add `session_poll_votes`, `payment_messages`, `participant_payments` updates, and `xp_events` filtered by session ref.

**Client wiring** (`sessions.$sessionId.host.tsx`)
- New hook `useSessionLiveStats(sessionId)` subscribes to four channels and invalidates the relevant React Query keys (`['host-dashboard', id]`, `['xp-feed', id]`, `['poll-results', pollId]`).
- Optimistic vote updates in poll cards; participant counts animate (count-up) on insert; XP feed prepends with confetti pulse on new row.

## Sequence
1. One combined migration covering sections 1–4 (enum + tables + RPCs + RLS + realtime).
2. Server fn updates in `host-ops.functions.ts` + `payments-flow.functions.ts`.
3. UI: PollResultsCard, LuxuryQrPass nonce hook, PaymentThreadSheet moderation, CinematicPaymentStage states, realtime hook.
4. Light QA: type-check, smoke render of `/sessions/$id/host`.

## Non-goals (deferred)
- Push notification routing for refunds (in-app notification only).
- Stripe/HitPay refund automation — refund flow is currently manual logging; integrating with provider refund APIs is out of scope.
