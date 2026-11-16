# Spec036 R181 — A181 safe friend-request realtime invalidation

## Source and production verification
- `use-chats-unread-total` has subscribed to `public.friendships` Realtime events, but production `pg_publication_tables` shows the table in **zero publications**. That listener cannot deliver cross-device friend requests, even when the UI appears connected.
- `requestFriend` server function already emits a recipient-specific `notifications` row of type `friend_request` when an actual new pending request is created. Production `notifications` table **is** published in `supabase_realtime`, with RLS SELECT `user_id=auth.uid()`; notifications are not public. No need to widen friendship replication or introduce service-role client reads.
- Existing `get_my_chat_unreads()` RPC includes pending incoming friend requests under `kind='request'`, so a normal invalidation updates the real count rather than inventing a badge.

## Narrow R181 change
1. Replace the dead `friendships` subscription with `notifications` `INSERT` filtered to current `uid`; inspect only `payload.new.type==='friend_request'` (no body or other PII) and schedule the existing 5-second coalesced refresh.
2. On matching event refresh the account-scoped `chats-unread`, `chats-overview`, `friend-requests-incoming` and `people-you-might-know` keys. Unrelated notifications and chat messages must not repeatedly fetch suggestions. Maintain actor-scoped response guard and existing visibility/focus/online resynchronization.
3. No database migration, new notification side effects, user messages, role elevation, row changes or client realtime publication changes.

## Evidence / acceptance
- [x] Production verified notifications publication, RLS owned SELECT; friendship table missing; `requestFriend` insertion and `get_my_chat_unreads` friend count function confirmed.
- [x] Focused 18/18 tests cover actor-bound notification setup, ignoring unrelated types, burst coalescing, unread/request/suggestion invalidation, stale actor and existing chat behavior.
- [ ] Full pre-push 8GB TS and guard, diff review, reviewed PR, Lovable SHA and public `x-deployment-id`.
- [ ] True two-account notification delivery and privacy acceptance on real authorized clients (new request while recipient app foreground/background). Notifications are best-effort; focus/online fallbacks already exist. Friend acceptance sent to requester is not an existing realtime event in this slice; do not claim instant two-way state sync.
- [ ] A183–A189 seven new support/chat UI screenshots tracked separately in R182.

This is follow-up to A181, not a new owner annotation.
