# Premium Payments Console Upgrade

This is a large brief. To ship something solid (and not a half-baked everything), I'll split it into two phases. **Phase 1** delivers the core moderation experience you described — premium UI, mandatory rejection reasons, audit log, AI smart chat messages, realtime, filters, receipt preview, notifications. **Phase 2** is the heavy AI/fraud work that needs separate scoping.

---

## Phase 1 — Build now

### 1. Premium UI redesign of `/sessions/:id/payments`
- Dark luxury panel with glass surfaces, emerald approve / soft red reject states, gold accents, smooth motion.
- Header pills: **All · Pending · Approved · Rejected · Suspicious** (count badges).
- Mobile-first cards with avatar, name, method chip, amount, submitted time, status badge, **AI confidence chip** (computed from a lightweight heuristic — see Phase 2 for real ML).
- Tap row → premium **Receipt Preview Modal** (zoom, pan, full-screen image, payment metadata, action bar at bottom).

### 2. Mandatory rejection reason
- Reject button opens a sheet with preset reasons (Amount mismatch · Screenshot unclear · Receiver mismatch · Suspicious transaction · Invalid proof · Cropped) **+ free-text**.
- Cannot submit without a reason. Server already supports `reason` on `decidePayment`.
- Add a third action: **Request re-upload** (new payment status `reupload_requested` via migration; participant sees it on session page with "Re-upload" CTA — wires into existing upload flow).

### 3. AI-generated smart chat messages
- New server function `generatePaymentMessage` calls Lovable AI Gateway (`google/gemini-3-flash-preview`) to produce a polished system message based on action + reason.
- Auto-posts into the existing `payment_messages` thread on approve / reject / re-upload.
- Falls back to a templated message if the AI call fails (no blocking the action).

### 4. Audit log drawer
- New table `payment_audit_logs` (action, actor_id, payment_id, previous_status, new_status, reason, created_at). RLS: host of the session can read; service role writes via server function.
- Server-side `decidePayment` and `requestReupload` insert audit rows.
- Drawer in console shows realtime stream of actions for this session (Supabase realtime channel).

### 5. Realtime updates
- Subscribe to `participant_payments` and `payment_audit_logs` filtered by `session_id`. Rows + counts update without refresh.

### 6. Notifications
- On approve/reject/re-upload, insert into existing `notifications` table for the participant (`payment_approved`, `payment_rejected`, `payment_reupload`).
- Toast on host side: floating glass with emerald glow on success, soft red on reject.

### 7. Suspicious flag (heuristic)
- Compute client-side flag for: missing receipt image on `upload` method, amount mismatch vs `sessions.fee_cents`, very fast resubmit (<60s after rejection), duplicate `receipt_path` across users.
- Show "Suspicious" pill + subtle red outline on the row. Host can still approve/reject manually.

---

## Phase 2 — Defer (needs separate scoping)

These need real infrastructure and budget decisions, so I'd rather not stub them:

- **OCR + extracted payment details** on the receipt — needs a vision pipeline (Gemini multimodal call per receipt, or a dedicated OCR service). Adds latency + cost per upload.
- **Real AI fraud confidence score** — needs training data or a vision-based heuristic prompt; results vary in quality.
- **Swipe actions on rows** — gesture handling on mobile; nice-to-have after the rest lands.

If you want, after Phase 1 ships I can do Phase 2 next, or pick a subset (e.g. just OCR with Gemini vision).

---

## Technical notes

- New migration: `payment_audit_logs` table + `reupload_requested` enum value on `payment_status`.
- New server functions: `requestReupload`, `generatePaymentMessage`, `listPaymentAuditLogs`.
- Updated `decidePayment` to enforce reason on reject, write audit row, post AI system message, insert notification.
- New components: `ReceiptPreviewModal`, `RejectReasonSheet`, `AuditLogDrawer`, `StatusFilterPills`, `SuspiciousChip`.
- All UI uses existing semantic tokens (`bg-gradient-onyx`, `text-gold`, `text-emerald-glow`, `shadow-emerald-soft`) — no new color tokens needed.
- Lovable AI Gateway already wired (`LOVABLE_API_KEY` present).

Approve to proceed with Phase 1, or tell me which pieces to add/drop.
