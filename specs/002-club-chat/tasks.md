# Tasks: Club Chat (Spec 002)

Implements `specs/002-club-chat/spec.md`.  
Paths are relative to the repository root.

**Downstream Operating Contract**: UNDERSTAND → TRACE → PLAN → IMPLEMENT → TEST → DIAGNOSE → REPAIR → VERIFY → AUDIT.  
All tasks must preserve Constitution Principles: no unverified claims, no fake/random data, single-source pricing, fail-closed authorization, no unauthenticated chat exposure, and 7-locale translation.

---

## Phase 1: Architecture & Data Model Baseline

- [ ] **T-CH01 [P0] [OWNER-GATED] Authored Migration for Club Chat Schema**
  - **Action**: Author `supabase/migrations/20260904120000_club_chat_schema.sql` defining:
    - `club_chat_channels`: `id (uuid, pk)`, `club_id (uuid, fk -> clubs.id on delete cascade)`, `enabled (boolean default true)`, `retention_days (integer default 90)`, `created_at`, `updated_at`.
    - `club_chat_messages`: `id (uuid, pk)`, `channel_id (uuid, fk -> club_chat_channels.id on delete cascade)`, `sender_id (uuid, fk -> auth.users.id on delete set null)`, `body (text, max 2000 chars)`, `deleted_at (timestamptz)`, `created_at (timestamptz default now())`.
    - `club_chat_reports`: `id (uuid, pk)`, `message_id (uuid, fk -> club_chat_messages.id on delete cascade)`, `reporter_id (uuid, fk -> auth.users.id)`, `reason (text)`, `resolved_at (timestamptz)`, `resolved_by (uuid)`.
    - `club_chat_moderation_logs`: `id (uuid, pk)`, `club_id (uuid)`, `actor_id (uuid)`, `target_id (uuid)`, `action (text: 'delete_message' | 'mute_member' | 'remove_member')`, `reason (text)`, `created_at (timestamptz default now())`.
    - `club_member_mutes`: `club_id (uuid)`, `user_id (uuid)`, `muted_until (timestamptz)`, primary key `(club_id, user_id)`.
  - **Exact Verified Path**: `supabase/migrations/20260904120000_club_chat_schema.sql`
  - **Dependencies**: None.
  - **Invariants**: RLS enabled on all tables; zero public read policies; messages table must never be queried directly by unauthenticated clients; `deleted_at` marks soft-delete for moderation auditing.
  - **Failure-Mode Warning**: A cheaper model will attempt to run `supabase db push` or apply the SQL to production directly. This is owner-gated; author the `.sql` file only and verify syntax locally.

- [ ] **T-CH02 [P0] [OWNER-GATED] Club Chat Row Level Security (RLS) Policies**
  - **Action**: In the same migration file, define strict RLS policies:
    - `club_chat_channels`: Selectable only by active club members (`club_members` table) where `enabled = true`, or by club owner/admin regardless of enabled state.
    - `club_chat_messages`: Selectable only by active club members where `deleted_at IS NULL` and sender is NOT in `user_blocks` where `blocker_id = auth.uid()`. Insertable only by non-muted active club members.
    - `club_chat_reports`: Insertable by any active member; selectable only by club owner and designated club admins/moderators. Reporter identity is strictly hidden from non-moderators.
  - **Exact Verified Path**: `supabase/migrations/20260904120000_club_chat_schema.sql`
  - **Dependencies**: T-CH01.
  - **Invariants**: No RLS bypass; service-role key is never exposed to client bundles.
  - **Failure-Mode Warning**: A cheaper implementation would grant `SELECT` on messages to all authenticated users, leaking private club conversations across club boundaries.

---

## Phase 2: Server Functions & Authorization Boundaries

- [ ] **T-CH03 [P0] Server Function: Get Channel & Message History**
  - **Action**: Create `src/lib/club-chat.functions.ts` exporting `getClubChatMessages` server function with TanStack Start `createServerFn`:
    - Input: `z.object({ clubId: z.string().uuid(), cursor: z.string().optional(), limit: z.number().int().min(1).max(100).default(50) })`.
    - Validates caller authentication and verifies caller is active member of `clubId`.
    - Filters out messages from blocked users and messages older than channel `retention_days`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Dependencies**: T-CH01, T-CH02.
  - **Invariants**: Returns `reason: "restricted"` when user is not a club member; returns `reason: "unshipped"` when chat is disabled; returns `deleted_at: null` messages only.
  - **Failure-Mode Warning**: A naive implementation would fetch all rows into JavaScript memory and filter client-side, causing memory bloat and leaking private messages over the network.

- [ ] **T-CH04 [P0] Server Function: Post Message with Mute & Rate-Limit Check**
  - **Action**: In `src/lib/club-chat.functions.ts`, export `sendClubChatMessage`:
    - Input: `z.object({ clubId: z.string().uuid(), body: z.string().trim().min(1).max(2000) })`.
    - Queries `club_member_mutes` for `user_id = caller_id AND muted_until > now()`. If muted, throws descriptive error naming remaining mute duration.
    - Enforces rate-limit (maximum 5 messages per 10 seconds per user).
    - Inserts into `club_chat_messages`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Dependencies**: T-CH03.
  - **Invariants**: Whitespace-only messages rejected by Zod; message length capped at 2000 characters; user cannot send messages to clubs they do not belong to.
  - **Failure-Mode Warning**: A cheaper model will omit the server-side mute check, allowing muted users to bypass client UI disables and spam the room.

- [ ] **T-CH05 [P1] Server Function: Moderation Actions (Delete, Mute, Report)**
  - **Action**: In `src/lib/club-chat.functions.ts`, implement:
    - `deleteClubChatMessage({ clubId, messageId, reason })`: Verifies caller is club owner/admin; sets `deleted_at = now()`; inserts audit log row into `club_chat_moderation_logs`.
    - `muteClubMember({ clubId, targetUserId, durationMinutes, reason })`: Verifies caller is club owner/admin; upserts `club_member_mutes`; records audit row.
    - `reportClubChatMessage({ clubId, messageId, reason })`: Verifies caller is member; inserts into `club_chat_reports`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Dependencies**: T-CH03, T-CH04.
  - **Invariants**: Every moderation mutation MUST append an audit log row with actor, timestamp, reason, and target. Non-admins cannot call delete or mute.
  - **Failure-Mode Warning**: A cheaper implementation would perform hard `DELETE` queries, destroying audit trails and preventing moderation reviews.

---

## Phase 3: Client Components & Presentation

- [ ] **T-CH06 [P1] Club Chat Surface & Route Mounting**
  - **Action**: Create `src/routes/clubs.$clubId.chat.tsx` mounted inside club layout:
    - Reads club chat status and message feed via React Query `["club-chat", clubId]`.
    - Implements distinct 5 states: Loading (`ChatSkeleton`), Restricted (prompt to join club), Empty (`"No messages yet — start the conversation"`), Failed (`"Couldn't load chat"`), Success.
    - If chat is disabled by owner, renders clean informational message or redirects to club overview without throwing 404.
  - **Exact Verified Path**: `src/routes/clubs.$clubId.chat.tsx`
  - **Dependencies**: T-CH03, `src/lib/club-sections.ts`.
  - **Invariants**: Adheres to Obsidian ground theme; no horizontal scrolling at 375px; uses virtualized feed for message lists > 50 items.
  - **Failure-Mode Warning**: A cheaper model will merge chat into announcements or display raw error JSON when user lacks membership.

- [ ] **T-CH07 [P1] Message Composer with Mute State & Character Counter**
  - **Action**: Create `src/components/clubs/chat/ChatMessageComposer.tsx`:
    - Responsive textarea with auto-grow up to 120px.
    - Character counter (`X / 2000`) turning amber at 1900 chars.
    - Send button with minimum `44px` touch target and loading spinner.
    - When user is muted, textarea is disabled and displays: `"You are muted until [time]"`.
  - **Exact Verified Path**: `src/components/clubs/chat/ChatMessageComposer.tsx`
  - **Dependencies**: T-CH04.
  - **Invariants**: Enter sends message, Shift+Enter creates newline; empty/whitespace string disables send button; mobile keyboard does not obscure input.
  - **Failure-Mode Warning**: A naive implementation would submit on mobile virtual keyboard action without debounce, leading to duplicate posts.

- [ ] **T-CH08 [P1] Moderation Modal & Message Action Menu**
  - **Action**: Create `src/components/clubs/chat/ChatMessageActions.tsx` and `ChatModerationModal.tsx`:
    - Long-press (mobile) or ellipsis hover (desktop) reveals action sheet: Copy text, Report message, and for Admins: Delete message, Mute member (1h, 24h, 7d).
    - Requires explicit confirmation with reason before executing destructive moderation.
  - **Exact Verified Path**: `src/components/clubs/chat/ChatMessageActions.tsx`, `src/components/clubs/chat/ChatModerationModal.tsx`
  - **Dependencies**: T-CH05.
  - **Invariants**: Modal traps focus; accessible via keyboard (Tab and Enter); ARIA dialog attributes present.
  - **Failure-Mode Warning**: A cheaper model would delete without reason capture, violating Constitution Principle XIII.

---

## Phase 4: Localization & Accessibility (7 Locales + RTL)

- [ ] **T-CH09 [P1] Complete 7-Locale Translations for Club Chat**
  - **Action**: Add keys to `src/lib/i18n.tsx` across all seven dictionaries (`en`, `ms`, `ar`, `id`, `tr`, `ur`, `fr`):
    - `club.chat.title`, `club.chat.placeholder`, `club.chat.send`, `club.chat.disabled`, `club.chat.membersOnly`, `club.chat.mutedNotice`, `club.chat.report`, `club.chat.delete`, `club.chat.mute`, `club.chat.retentionNotice`.
  - **Exact Verified Path**: `src/lib/i18n.tsx`
  - **Dependencies**: T-CH06, T-CH07, T-CH08.
  - **Invariants**: All 7 language dictionaries must contain every key; zero English hardcoded text in chat components.
  - **Failure-Mode Warning**: A cheaper model would translate English only or use machine-translated placeholders that break RTL layout.

- [ ] **T-CH10 [P2] 375px Mobile, RTL & Contrast Verification Pass**
  - **Action**: Audit `clubs.$clubId.chat.tsx` at 375px viewport and with `dir="rtl"`:
    - Message bubbles align start/end correctly in RTL (`ar`, `ur`).
    - Avatars, timestamps, and action icons flow naturally without overlap.
    - Contrast ratio of all chat text against dark backgrounds meets WCAG AA (>= 4.5:1).
  - **Exact Verified Path**: `src/routes/clubs.$clubId.chat.tsx`, `src/components/clubs/chat/`
  - **Dependencies**: T-CH06, T-CH09.
  - **Invariants**: `scrollWidth <= clientWidth` at 375px; interactive controls >= 44px touch targets.
  - **Failure-Mode Warning**: A cheaper model will use fixed `left` and `right` CSS positioning that reverses incorrectly in Arabic/Urdu.

---

## Phase 5: Automated Testing & Verification Gate

- [ ] **T-CH11 [P0] Unit Tests: Authorization, Mute, and Retention Logic**
  - **Action**: Author `src/test/club-chat-authorization.test.ts` testing:
    - Non-member read attempt returns restricted error / empty.
    - Muted user cannot post message.
    - Soft-deleted message does not appear in normal fetch.
    - Blocked user's messages are omitted from receiver's feed.
    - Retention filter drops messages older than configured window.
  - **Exact Verified Path**: `src/test/club-chat-authorization.test.ts`
  - **Dependencies**: T-CH03, T-CH04, T-CH05.
  - **Invariants**: Unit tests run in Vitest without network dependencies.
  - **Failure-Mode Warning**: A cheaper model will write mock assertions that always return `true` without exercising the actual filter branches.

- [ ] **T-CH12 [P0] Component Tests: 5 States & A11y Traversal**
  - **Action**: Author `src/test/club-chat-component.test.tsx`:
    - Renders all 5 states (loading skeleton, restricted sign-in banner, disabled notice, empty room, populated feed).
    - Tests Tab key sequential reachability from composer input to send button and action triggers.
  - **Exact Verified Path**: `src/test/club-chat-component.test.tsx`
  - **Dependencies**: T-CH06, T-CH07, T-CH10.
  - **Invariants**: Tests pass under `npx vitest run --project unit`.
  - **Failure-Mode Warning**: A cheaper model would assert element presence by generic text matching rather than dedicated `data-testid` and ARIA roles.
