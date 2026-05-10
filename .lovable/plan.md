# Phase 7 + 8 — Realtime Chat & Club System

Extends the basic session chat from Phase 6 into a full media-rich realtime experience, then builds the Club ecosystem (currently mocked) on top of the existing `clubs`, `club_members`, `club_sponsors`, `gallery_*`, `tournaments` tables.

## Phase 7 — Realtime Chat (extensions)

### Storage
- New public bucket `chat-media` for images and voice notes.
- RLS on `storage.objects`: only session host or `joined`/`attended` participants of the session encoded in the path (`<session_id>/<user_id>/<file>`) can INSERT; SELECT is public-read for simplicity (URLs are unguessable UUIDs); DELETE limited to uploader.

### Schema additions
- `session_chat_messages`: add `kind` enum (`text`, `image`, `voice`, `system`), `duration_ms` (voice), `width`/`height` (image), `deleted_at`.
- New `session_chat_reactions(message_id, user_id, emoji)` with unique `(message_id, user_id, emoji)` and RLS gated by participant check.
- New `session_chat_reads(session_id, user_id, last_read_at)` — one row per (session, user); RLS owner-only writes.
- Realtime broadcast channel `session-chat-<id>` for typing indicators (no DB).

### Server functions (`src/lib/chat.functions.ts`)
- `markSessionRead({ sessionId })` — upserts `session_chat_reads`.
- `getUnreadCounts()` — returns unread count per session the user is in (used by Sessions tab badges).
- `deleteMessage({ id })` — soft-delete (set `deleted_at`) for own messages.

### UI work
- `src/routes/sessions.$sessionId.chat.tsx` — extend existing route:
  - Image attach via `+` menu → upload to `chat-media`, insert message with `kind=image`.
  - Voice notes: hold-to-record (MediaRecorder, opus/webm), waveform preview, upload, `kind=voice` with playback bubble.
  - Reactions: long-press / tap `…` → emoji picker (curated set: ❤️ 🔥 💪 🤲 ✅ 😂). Double-tap to ❤️.
  - Typing indicator via `channel.track({ typing: true })` + presence; debounced 3 s.
  - Read receipts: avatar stack of users whose `last_read_at >= message.created_at` under last own message.
  - Reply-to via existing `reply_to` column with quoted snippet.
  - Mark-as-read on mount and on new message arrival when tab visible.
- `src/components/chat/`:
  - `MessageBubble`, `ImageBubble`, `VoiceBubble`, `ReactionRow`, `EmojiPicker`, `TypingDots`, `RecorderButton`, `AttachmentMenu`, `ReadReceipts`.

### Performance
- Initial fetch: last 100 messages, infinite-scroll older via cursor on `created_at`.
- Single realtime channel per session; cleanup on unmount.
- Image bubbles use intrinsic `width`/`height` to avoid CLS; lazy-loaded.

## Phase 8 — Club System

### Schema additions
- `clubs`: add `region` already exists, add `tags TEXT[]`, `member_count` (denormalized via trigger on `club_members`), `is_recruiting BOOLEAN`.
- New `club_announcements(club_id, author_id, title, body, pinned, created_at)` — RLS: read by club members or public if club is public; write by club admin/owner.
- New `club_rankings(club_id, user_id, points, wins, losses, mvp_count, updated_at)` — recomputed by trigger when `tournament_matches` rows complete.
- `gallery_albums` already supports `club_id`; reuse it for club galleries.

### Server functions (`src/lib/clubs.functions.ts`)
- `createClub({ name, slug, sport_id, description, region })` — creator becomes `owner` in `club_members`.
- `joinClub` / `leaveClub` / `updateMemberRole`.
- `postAnnouncement`, `pinAnnouncement`, `deleteAnnouncement`.
- `listMyClubs`, `getClubDetail` (includes members, rankings, upcoming sessions, recent announcements, latest album cover, sponsors).
- `listClubsDiscovery({ sport_id?, region?, search? })`.

### Routes
- `src/routes/_tabs.clubs.tsx` — replace mock with real data: My Clubs (top) + Discover feed with sport/region filters and search.
- `src/routes/clubs.new.tsx` — multi-step create flow (name + slug + sport, region, description, banner/logo upload to new `club-media` bucket).
- `src/routes/clubs.$clubId.tsx` — main detail with tabbed sections (Overview, Sessions, Match History, Crew, Gallery, Sponsors, Rankings, Announcements). Mobile uses horizontal pill tabs.
- `src/routes/clubs.$clubId.edit.tsx` — admin-only settings, member role management, sponsor management.
- `src/routes/clubs.$clubId.announcements.new.tsx` — admin announcement composer.

### Storage
- Public bucket `club-media` for logos, banners, gallery items. Path `<club_id>/<kind>/<file>`. INSERT gated by `is_club_admin(club_id, auth.uid())`.

### Permissions model (already partially in DB)
- `club_role` enum: `owner`, `admin`, `member`. Owner can promote/demote and delete club. `is_club_admin` SECURITY DEFINER already exists; reuse for new tables' RLS.

### Rankings
- Trigger `tournament_matches_after_complete` (when `completed_at` set): updates `club_rankings` for both clubs (3 pts win / 1 draw / 0 loss). MVP increments `mvp_count` for `mvp_user_id`.
- Club detail ranking tab shows top 10 members of the club by points.

## Cuts / deferred
- Live tournament scoring UI → Phase 9.
- Jersey store inside club tab → links into Phase 10 store; just shows products filtered by `club_id`.
- Push notifications for chat / announcements → Phase 13; in-app notifications written via `create_notification` already.
- Google/Apple Calendar export of club events → later.
- Encryption / message edit history → out of scope.

## Files (new)
- `supabase/migrations/<ts>_chat_extensions.sql`
- `supabase/migrations/<ts>_clubs_extensions.sql`
- `src/lib/chat.functions.ts`
- `src/lib/clubs.functions.ts`
- `src/components/chat/*` (8 components)
- `src/components/clubs/{ClubHero,MemberList,AnnouncementCard,RankingTable,ClubTabs,GalleryGrid}.tsx`
- `src/routes/clubs.new.tsx`, `clubs.$clubId.tsx`, `clubs.$clubId.edit.tsx`, `clubs.$clubId.announcements.new.tsx`

## Dependencies
- `wavesurfer.js` (voice waveform) — small, browser-only; gate with `<ClientOnly>` to avoid SSR `window` errors.
- `emoji-mart` (curated picker) — optional, can use a hand-rolled 6-emoji bar to skip the dep.

## Open questions
1. Voice notes — keep hold-to-record + waveform, or simpler tap-to-record + duration only? Default: hold-to-record with waveform.
2. Emoji picker — curated 6-reaction bar (no dep) or full `emoji-mart`? Default: curated.
3. Club join flow — open join (anyone can join) or request-to-join queue? Default: open join now, add requests later if needed.
