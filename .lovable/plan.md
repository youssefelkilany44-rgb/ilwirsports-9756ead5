## Session Chat Lifecycle

Implement full lifecycle for session chats: active/ended/cancelled/locked states, auto-lock 3h after end, host controls, history tab, and AI summary.

### 1. Database (migration)

Add to `sessions` table:
- `chat_status text default 'active'` — `active | ended | cancelled | locked`
- `chat_locked_at timestamptz`
- `chat_archived_at timestamptz`
- `chat_read_only boolean default false`
- `chat_ended_summary jsonb` (player count, message count, peak time, closing line)

Add `is_pinned`, `is_announcement`, `deleted_at`, `deleted_by` to `session_messages` (if not present).

New helper SQL function `is_session_chat_open(_session_id, _user_id)`:
- returns false if session.status = 'cancelled'
- returns false if chat_read_only = true
- returns false if now() > end_at + 3h (auto-lock)
- returns false if participant moderation_status in ('blocked','removed')
- else true

RPCs:
- `host_lock_chat(_session_id, _reason)` — sets chat_status=locked, read_only=true
- `host_unlock_chat(_session_id)` — only if before end_at+3h
- `host_end_chat(_session_id)` — manual end, sets chat_status=ended, locked_at=now, read_only=true
- `host_pin_message(_message_id)` / unpin
- `host_delete_message(_message_id)` — soft delete
- `generate_session_chat_summary(_session_id)` — computes counts, sets chat_ended_summary, chat_archived_at

Update RLS on `session_messages` INSERT to check `is_session_chat_open()`.

### 2. Server functions (`src/lib/session-chat-lifecycle.functions.ts`)

- `lockChat`, `unlockChat`, `endChat`, `pinMessage`, `deleteMessage`, `generateChatSummary` — wrap RPCs via `requireSupabaseAuth`.
- AI summary calls Lovable AI Gateway (`google/gemini-2.5-flash`) for closing line; counts done in SQL.

### 3. Chat UI (`src/routes/sessions_.$sessionId.chat.tsx`)

- Compute `chatLocked`, `lockReason` (ended | cancelled | blocked | manual).
- Live status indicator + countdown timer when active.
- When locked: replace composer with banner ("Session ended • Chat archived..." / "Session cancelled..." / "Access removed by host"); disable reactions, attachments, polls.
- Pinned messages strip at top; announcement style for host messages.
- Host controls menu: End chat, Lock now, Reopen (if within window), Delete message, Mute participant.
- Timeline divider "Session ended" between live and post-end messages.
- AI summary card at end of transcript when archived.

### 4. Chats tab (`src/routes/_tabs.chats.tsx`)

Replace existing filters with: Active, Hosting, Upcoming, Ended, Cancelled, Blocked, History.
- Move ended/cancelled sessions into History view.
- Row visual states: greyed badge, "Ended"/"Cancelled" chip, lock icon, "Read-only" label.
- Dimmed green glow on archived rows; smooth fade transition.

### 5. Auto-lock

Server route `src/routes/api/public/cron-lock-chats.ts` (signed) that runs SQL to lock chats past `end_at + 3h` and generate summaries. Also compute lock state client-side via `is_session_chat_open` so UI is correct even before cron runs.

### Technical notes

- Preserve all history; only soft-delete messages.
- Realtime: subscribe to `sessions` row changes so chat_status flips propagate instantly.
- Toasts on lock/unlock/end events for participants.
