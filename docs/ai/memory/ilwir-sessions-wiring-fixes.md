---
name: ilwir-sessions-wiring-fixes
description: "Session-core wiring bugs found by 3 deep audits 2026-06-27 — the E1/E2/E3 fix plan (chat realtime, requests/payment delivery, host participant mgmt)"
metadata:
  node_type: memory
  type: project
  originSessionId: 81301192-50ae-4260-b4b1-f8c154933d31
---

# Session-core wiring fixes (audited 2026-06-27) — E1/E2/E3 plan

3 subagent audits of the LOCAL dump (`last soruce codes\last`). All bugs = "write works, recipient surface/realtime not wired." Split into 3 prompts.

## E1 — Chat lock/unlock realtime (player + host instant) — STATUS: prompt delivered
- **Player never-updates (root):** messages/reactions/reads realtime channel is built inside the ONE-SHOT mount effect (chat.tsx ~364-481, deps [sessionId]) and torn down on lock (chat.tsx 960-965), NEVER re-subscribed on reopen; player locked-at-mount (359-361 early return) never gets it. Fix: move channel setup to its own useEffect keyed on [sessionId, readOnly]/chat_status so it re-subscribes on reopen.
- **Host latency:** hostLock/hostUnlock/hostEnd (chat.tsx 997-1012) have NO optimistic setSessionMeta — host waits for its own WS echo. Fix: optimistic setSessionMeta after RPC.
- **Toast over-fires:** lifecycle handler toasts on every sessions UPDATE (chat.tsx 988-991), not on transition. Gate on prev.chat_status !== new.
- **No system message** on lock/unlock/end. RPCs host_lock_chat/host_unlock_chat/host_end_chat (migration 20260515172446) insert nothing. Add kind='system' insert (durable + rides message realtime = instant cross-user signal). SystemRow already renders it (chat.tsx 1362), excluded from unread.
- **Chat-tab badge:** _tabs.chats.tsx (82-93) + use-chats-unread-total.ts (166-194) don't subscribe to `sessions` table → lock/end/reopen don't refresh badge/filters; also only observe message INSERT not UPDATE (soft-delete via host_delete_message misses). Cutoff logic GREATEST(last_read,my_last_msg)+kind='system' excluded is INTACT/correct.

## E2 — Requests visibility + payment-console messaging delivery
- **Friend request orphaned:** requestFriend (social.functions.ts 85-124) writes `friendships` correctly BUT (a) FriendRequestsCard (social/FriendRequestsCard.tsx, built for /notifications top) is MOUNTED NOWHERE, (b) requestFriend creates NO notification/push. Fix: mount FriendRequestsCard in notifications.tsx + add notification on requestFriend (mirror decidePayment payments-flow.functions.ts 871-892) + add friend_request icon case (notifications.tsx 40).
- **Chats Requests tab = hardcoded empty shell** (_tabs.chats.tsx 205 → RequestsEmpty). No message-request data model (dm_threads has no status col). Recommended fix (A): repurpose Requests tab to show incoming FRIEND requests via listIncomingFriendRequests (social-extras.functions.ts 22-53, already works) + fold count into useChatsUnreadTotal for nav bubble.
- **Payment console message not delivered:** sendPaymentMessage (payments-flow.functions.ts 1131-1173) = bare INSERT into payment_messages, NO notification/push, AND no participant-side UI reads payment_messages (only host console route). Fix: mirror decidePayment (insert notifications row + notifyUsers) + give participant a thread reader (surface payment_messages in their session payment screen). Receipt-image view IS wired well (ReceiptPreviewModal). decidePayment/moderateParticipant DO notify. File: src/routes/sessions_.$sessionId/payments.tsx.

## E3 — Host participant management
- **Host in own roster:** createSession auto-joins host (sessions.functions.ts 169-174) ignoring include_host; getHostDashboard (host-ops.functions.ts 35-93) doesn't exclude host → host shows in Joined + inflates noShow/attendanceRate counts. Fix: exclude host in getHostDashboard, return separate host obj, render as gold "Host · Playing/Not playing" pill (Crown icon).
- **Remove/kick MISSING** (enum has 'kicked' + moderation_* cols unused): add removeParticipant fn (mirror reconcileAttendance + waitlist promotion).
- **No-show MISSING + enum lacks 'no_show'** (readers profile-full.functions.ts 93,162 already assume it = dead branches). Add enum value + markNoShow fn (reflects to profile DIS/discipline).
- **DM from host roster MISSING** (exists on user detail sessions.$sessionId.tsx 1468-1479 via /sessions/$id/dm/$userId + ensureDmThread organizer.functions.ts 46-67). Reuse on host People rows (host.tsx 1078).
- **Confirmed/pending chips:** paymentState (host.tsx 842) shows red "Unpaid" on FREE sessions (no fee check — C2 may have fixed in cloud, verify). Model: free=attendance chips (Joined/Checked-in/No-show, no payment), paid=payment+attendance, venue=Confirmed/Pending+attendance.
- **Tier rings/VerifiedTick MISSING on BOTH host roster (host.tsx 1083) AND user detail roster (sessions.$sessionId.tsx 1447)** — plain initial circles. profile-cache.server.ts fetchProfilesByIds (100) doesn't select display_tier. Fix: widen select + swap to AvatarTier + VerifiedTick both surfaces.
- **UX:** 3-dot → bottom-sheet per participant (reuse existing sheet shell host.tsx 1000-1058): Message/Mark attended/Mark no-show/Remove/View profile. Patterns: Spond/TeamSnap tap-row→action-sheet; Heja segmented RSVP status.

## LAUNCH-BLOCKERS found by sweep 2026-06-27 (G2 prompt)
- **B1 FAKE PRAYER TIMES:** _tabs.deen.tsx:540 renders {p.time} from hardcoded src/lib/mock.ts:136-142 (Fajr 5:54 etc) — same for every user/city/date. Wire REAL per-location/date source (app likely already has aladhan via Qibla/prayer-log — reuse, don't build new). Kill mock.ts import from live route. BLOCKER (Muslim app).
- **B2 CLUB TIER LIMIT NOT ENFORCED:** clubs.three(pro)/clubs.unlimited(elite)/FREE_LIMITS.clubsMax=1 checked NOWHERE. createClub (clubs.functions.ts:52-69) no guard; clubs.new.tsx no gate. Free users create unlimited clubs. Fix: count owner clubs + gate by tier, fail-closed, server+client. BLOCKER tier leak.
- **B3 MVP COUNT≠HISTORY:** profile MVP count (profile.functions.ts:48-51) sums tournament_matches.mvp_user_id + session_game_log.mvp_user_id + sessions.mvp_user_id; history (mvp.functions.ts:148 getUserMvpHistory) reads only session_mvp_awards → headline N ≠ list. Canonical = session_mvp_awards; count==history list length REQUIRED. (= the D2 unification.)
- MEDIUMs: history.full no 30d cutoff; streak.freezes2 not bumped to 2 for Plus (user-streaks.functions.ts:23); TWO session-chat unread computes (chat-unread.ts in-mem Set vs session-unread.ts last_read_at) can disagree — unify.
- CONFIRMED CLEAN (sweep): AI insights gated, reputation unified, store discounts/early-access/fixtures/arena/fees/host all gated both layers. Only clubs.* leaked.

## Still queued from before (don't lose)
D1c (Format group edit), D1d (Community/Access edit), D2 (MVP UNIFICATION — critical, see below), D3 (Arena 10s countdown sound+voice), C4 (ILWIR Announcer).
D2 MVP dup: session_mvp_awards (mature host-award, 6 categories) vs sessions.mvp_user_id+session_mvp_votes (C3.6) vs session_game_log.mvp_user_id (C3) vs tournament_matches.mvp_user_id; profile.functions.ts:47 reads tournament only (wrong). Unify into one canonical store + one read helper.
