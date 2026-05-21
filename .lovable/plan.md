## ILWIR Connected Player Identity — Phased Plan

This is a large multi-surface system. I'll ship it in phases so each lands production-ready instead of partially wired everywhere.

---

### Phase 1 — Universal Clickable Identity + Quick Profile Sheet (THIS TURN)

Foundation that fixes the biggest pain (avatars not opening anything) and unlocks every later phase.

**Build:**
1. `src/components/identity/PlayerIdentityProvider.tsx` — small context + `useOpenPlayer(userId)` hook that opens a global `PlayerQuickSheet`.
2. `src/components/identity/PlayerQuickSheet.tsx` — premium bottom sheet (mobile) / centered modal (desktop) with:
   - Avatar, name, @handle, sport badges, level, attendance %, city, "Member since"
   - Mutual context row: sessions together, shared clubs
   - Quick actions: View full profile · Message · Invite to session · Add friend (stubbed if not yet wired) · Report
   - Online/active-today subtle dot
3. `src/components/identity/PlayerAvatar.tsx` — drop-in `<PlayerAvatar userId size />` that:
   - Loads avatar with caching + signed URL fallback
   - Renders initials fallback
   - Tap → opens `PlayerQuickSheet`
   - Keyboard accessible
4. `src/lib/player-identity.functions.ts` — single `getPlayerQuickProfile({ userId, viewerId })` server fn returning identity + mutual context (sessions, clubs, friend status if table exists) with 5-minute cache.
5. Mount `<PlayerIdentityProvider>` in `__root.tsx` once.
6. Replace raw avatar `<img>`/`<Avatar>` usages in **chat surfaces only** this turn:
   - `sessions_.$sessionId.chat.tsx`
   - `sessions_.$sessionId.dm.$participantUserId.tsx`
   - `clubs_.$clubId.room.tsx` (if present)
   - Session detail host/participant chips
   Other surfaces (clubs list, search rows, leaderboards) come in Phase 3.
7. Fix avatar display bug: centralize URL resolution in `PlayerAvatar` using existing `imgProps()` (Supabase render transforms + WebP) so host avatars finally render reliably.

**Why this first:** every other phase (friend system, search, full profile) hangs off "tap a player → see them". Without it, the rest is invisible.

---

### Phase 2 — Friend / Follow Graph + Realtime Presence

- `friendships` table (requester_id, addressee_id, status: pending|accepted|blocked) with RLS
- `follows` table (follower_id, followee_id) — lightweight
- Server fns: `requestFriend`, `respondFriend`, `unfriend`, `follow`, `unfollow`, `listFriends`, `suggestedConnections`
- Wire actions into `PlayerQuickSheet`
- Notifications row for friend requests
- Presence: lightweight `presence` table updated on app focus (online / active today / in session); subtle dot only

---

### Phase 3 — Premium Full Profile Page Rebuild

- `/u/$handle` rebuilt with: cover banner, sport identity grid, stats grid (sessions, hosted, attendance %, hours, weekly chart), achievements, clubs, mutual context for viewer, privacy-aware
- Privacy settings: public / friends-only / session-only / hidden stats
- Reuse existing `PlayerCard` design language; expand it into a full page

---

### Phase 4 — Chats-Tab Intelligent Search

- Single search bar searches: existing chats, friends, players, clubs, sessions
- Result rows: avatar + sport + level + mutual count + quick action
- Priority order: chats → friends → mutual → nearby → all
- Debounced + cached server fn

---

### Phase 5 — Mutual Context Everywhere

- Surface "played together 3×" / "2 shared clubs" inline in session participant rows, chat headers, and search results
- Premium status badges (verified host, elite, consistent) — subtle, never gamified

---

### Technical notes

- All new components use existing tokens (`emerald-core`, `gold`, `pearl`, `mist`, `onyx`) — no new colors
- Animations follow ILWIR motion policy: tap feedback, sheet transition, skeleton→content swap only. No ambient glows.
- `PlayerQuickSheet` uses TanStack Query with 5-min staleTime so reopening is instant
- No new realtime channels in Phase 1 — keeps it fast and avoids the "excessive polling" rule

---

**This turn I will ship Phase 1 in full.** Phases 2–5 land in subsequent turns so each is reviewable and the app never sits in a half-wired state.

Confirm to proceed with Phase 1, or tell me to reorder/expand.