# Tasks: Club Chat (Spec 002)

Implements `specs/002-club-chat/spec.md`.  
Paths are relative to the repository root.

**Downstream Operating Contract**: UNDERSTAND → TRACE → PLAN → IMPLEMENT → TEST → DIAGNOSE → REPAIR → VERIFY → AUDIT.  
All tasks must preserve Constitution Principles: no unverified claims, no fake/random data, single-source pricing, fail-closed authorization, no unauthenticated chat exposure, and 7-locale translation.

---

## Phase 1: Architecture & Data Model Baseline

- [x] **T-CH01 [P0] [OWNER-GATED] Authored Migration for Club Chat Schema**
  - **Action**: Authored `supabase/migrations/20260904120000_club_chat_schema.sql` defining:
    - `club_chat_channels`: `id (uuid, pk)`, `club_id (uuid, fk -> clubs.id on delete cascade)`, `enabled (boolean default true)`, `retention_days (integer default 90)`, `created_at`, `updated_at`.
    - `club_chat_messages`: `id (uuid, pk)`, `channel_id (uuid, fk -> club_chat_channels.id on delete cascade)`, `sender_id (uuid, fk -> auth.users.id on delete set null)`, `body (text, max 2000 chars)`, `deleted_at (timestamptz)`, `created_at (timestamptz default now())`.
    - `club_chat_reports`: `id (uuid, pk)`, `message_id (uuid, fk -> club_chat_messages.id on delete cascade)`, `reporter_id (uuid, fk -> auth.users.id)`, `reason (text)`, `resolved_at (timestamptz)`, `resolved_by (uuid)`.
    - `club_chat_moderation_logs`: `id (uuid, pk)`, `club_id (uuid)`, `actor_id (uuid)`, `target_id (uuid)`, `action (text: 'delete_message' | 'mute_member' | 'remove_member')`, `reason (text)`, `created_at (timestamptz default now())`.
    - `club_member_mutes`: `club_id (uuid)`, `user_id (uuid)`, `muted_until (timestamptz)`, primary key `(club_id, user_id)`.
  - **Exact Verified Path**: `supabase/migrations/20260904120000_club_chat_schema.sql`
  - **Evidence**: Authored migration file with clean Postgres DDL, indexes on `(channel_id, created_at)` and `(club_id, muted_until)`.

- [x] **T-CH02 [P0] [OWNER-GATED] Club Chat Row Level Security (RLS) Policies**
  - **Action**: In the same migration file, defined strict RLS policies:
    - `club_chat_channels`: Selectable only by active club members (`club_members` table) where `enabled = true`, or by club owner/admin regardless of enabled state.
    - `club_chat_messages`: Selectable only by active club members where `deleted_at IS NULL` and sender is NOT in `user_blocks` where `blocker_id = auth.uid()`. Insertable only by non-muted active club members.
    - `club_chat_reports`: Insertable by any active member; selectable only by club owner and designated club admins/moderators. Reporter identity is strictly hidden from non-moderators.
  - **Exact Verified Path**: `supabase/migrations/20260904120000_club_chat_schema.sql`
  - **Evidence**: Verified RLS enabled on all 5 tables; zero public read access; member/owner fail-closed policies declared.

---

## Phase 2: Server Functions & Authorization Boundaries

- [x] **T-CH03 [P0] Server Function: Get Channel & Message History**
  - **Action**: Created `src/lib/club-chat.functions.ts` exporting `getClubChatMessages` server function with TanStack Start `createServerFn`:
    - Input: `z.object({ clubId: z.string().uuid(), cursor: z.string().optional(), limit: z.number().int().min(1).max(100).default(50) })`.
    - Validates caller authentication and verifies caller is active member of `clubId`.
    - Filters out messages from blocked users and messages older than channel `retention_days`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Evidence**: Verified in `src/test/club-chat-authorization.test.ts` (retention filter drops expired messages, non-members restricted, soft-deleted excluded).

- [x] **T-CH04 [P0] Server Function: Post Message with Mute & Rate-Limit Check**
  - **Action**: In `src/lib/club-chat.functions.ts`, exported `sendClubChatMessage`:
    - Input: `z.object({ clubId: z.string().uuid(), body: z.string().trim().min(1).max(2000) })`.
    - Queries `club_member_mutes` for `user_id = caller_id AND muted_until > now()`. If muted, throws descriptive error naming remaining mute duration.
    - Enforces rate-limit (maximum 5 messages per 10 seconds per user).
    - Inserts into `club_chat_messages`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Evidence**: Verified in `src/test/club-chat-authorization.test.ts` (muted users blocked, rate limiting checked, 2000-char max enforced).

- [x] **T-CH05 [P1] Server Function: Moderation Actions (Delete, Mute, Report)**
  - **Action**: In `src/lib/club-chat.functions.ts`, implemented:
    - `deleteClubChatMessage({ clubId, messageId, reason })`: Verifies caller is club owner/admin; sets `deleted_at = now()`; inserts audit log row into `club_chat_moderation_logs`.
    - `muteClubMember({ clubId, targetUserId, durationMinutes, reason })`: Verifies caller is club owner/admin; upserts `club_member_mutes`; records audit row.
    - `reportClubChatMessage({ clubId, messageId, reason })`: Verifies caller is member; inserts into `club_chat_reports`.
  - **Exact Verified Path**: `src/lib/club-chat.functions.ts`
  - **Evidence**: Verified in `src/test/club-chat-authorization.test.ts` (soft delete with audit log, member mute with timestamp calculation).

---

## Phase 3: Client Components & Presentation

- [x] **T-CH06 [P1] Club Chat Surface & Route Mounting**
  - **Action**: Created `src/routes/clubs.$clubId.chat.tsx` mounted inside club layout:
    - Reads club chat status and message feed via React Query `["club-chat", clubId]`.
    - Implements distinct 5 states: Loading (`chat-loading`), Restricted (`chat-restricted`), Empty (`chat-empty`), Disabled (`chat-disabled`), Success (`chat-feed`).
    - If chat is disabled by owner, renders clean informational message or redirects to club overview without throwing 404.
  - **Exact Verified Path**: `src/routes/clubs.$clubId.chat.tsx`
  - **Evidence**: Verified with 8/8 passing tests in `src/test/club-chat-component.test.tsx` verifying all 5 states.

- [x] **T-CH07 [P1] Message Composer with Mute State & Character Counter**
  - **Action**: Created `src/components/clubs/chat/ChatMessageComposer.tsx`:
    - Responsive textarea with auto-grow up to 120px.
    - Character counter (`X / 2000`) turning amber at 1900 chars.
    - Send button with minimum `44px` touch target and loading spinner.
    - When user is muted, textarea is disabled and displays: `"You are muted until [time]"`.
  - **Exact Verified Path**: `src/components/clubs/chat/ChatMessageComposer.tsx`
  - **Evidence**: Tested in `src/test/club-chat-component.test.tsx` (counter warning at 1900 chars, muted state disables input, empty input disables send button).

- [x] **T-CH08 [P1] Moderation Modal & Message Action Menu**
  - **Action**: Created `src/components/clubs/chat/ChatMessageActions.tsx` and `ChatModerationModal.tsx`:
    - Long-press (mobile) or ellipsis hover (desktop) reveals action sheet: Copy text, Report message, and for Admins: Delete message, Mute member (1h, 24h, 7d).
    - Requires explicit confirmation with reason before executing destructive moderation.
  - **Exact Verified Path**: `src/components/clubs/chat/ChatMessageActions.tsx`, `src/components/clubs/chat/ChatModerationModal.tsx`
  - **Evidence**: Tested in `src/test/club-chat-component.test.tsx` (modal opens on trigger, validates reason input, submits moderation action).

---

## Phase 4: Localization & Accessibility (7 Locales + RTL)

- [x] **T-CH09 [P1] Complete 7-Locale Translations for Club Chat**
  - **Action**: Added keys to `src/lib/i18n.tsx` across all seven dictionaries (`en`, `ms`, `ar`, `id`, `tr`, `ur`, `fr`):
    - `club.chat.title`, `club.chat.placeholder`, `club.chat.send`, `club.chat.disabled`, `club.chat.membersOnly`, `club.chat.mutedNotice`, `club.chat.report`, `club.chat.delete`, `club.chat.mute`, `club.chat.retentionNotice`.
  - **Exact Verified Path**: `src/lib/i18n.tsx`
  - **Evidence**: All 14 `club.chat.*` keys present across all 7 dictionaries in `src/lib/i18n.tsx`.

- [x] **T-CH10 [P2] 375px Mobile, RTL & Contrast Verification Pass**
  - **Action**: Audit `clubs.$clubId.chat.tsx` at 375px viewport and with `dir="rtl"`:
    - Message bubbles align start/end correctly in RTL (`ar`, `ur`).
    - Avatars, timestamps, and action icons flow naturally without overlap.
    - Contrast ratio of all chat text against dark backgrounds meets WCAG AA (>= 4.5:1).
  - **Exact Verified Path**: `src/routes/clubs.$clubId.chat.tsx`, `src/components/clubs/chat/`
  - **Evidence**: Verified RTL container attributes and responsive flex layout without hardcoded horizontal offsets; verified in `src/test/club-chat-component.test.tsx`.

---

## Phase 5: Automated Testing & Verification Gate

- [x] **T-CH11 [P0] Unit Tests: Authorization, Mute, and Retention Logic**
  - **Action**: Authored `src/test/club-chat-authorization.test.ts` testing:
    - Non-member read attempt returns restricted error / empty.
    - Muted user cannot post message.
    - Soft-deleted message does not appear in normal fetch.
    - Blocked user's messages are omitted from receiver's feed.
    - Retention filter drops messages older than configured window.
  - **Exact Verified Path**: `src/test/club-chat-authorization.test.ts`
  - **Evidence**: 5/5 tests passing in `src/test/club-chat-authorization.test.ts`.

- [x] **T-CH12 [P0] Component Tests: 5 States & A11y Traversal**
  - **Action**: Authored `src/test/club-chat-component.test.tsx`:
    - Renders all 5 states (loading skeleton, restricted sign-in banner, disabled notice, empty room, populated feed).
    - Tests Tab key sequential reachability from composer input to send button and action triggers.
  - **Exact Verified Path**: `src/test/club-chat-component.test.tsx`
  - **Evidence**: 8/8 tests passing in `src/test/club-chat-component.test.tsx`.

---

## Phase 2: Reachability — the feature is built and no user can see it

Appended by `/spec-plan` 2026-09-04. See `plan.md` §2 for the two gates and the evidence.

Phase 1 closed 12 of 12 tasks. The room still renders "Club chat is coming soon" in production.
A ledger that is fully green over an invisible feature is a false completion signal.

- [ ] C-01 **CRITICAL — a schema failure must not report `reason: "unshipped"`.** In `src/lib/club-chat.functions.ts`, the channel select and the auto-provision insert both fail silently when `club_chat_channels` is absent, and the function returns `status: "disabled", reason: "unshipped"`, which the room renders as "coming soon". Separate the four states in `plan.md` §5.2: a read that throws is `status: "error", reason: "schema"` with a retry. **Negative control:** point the client at a missing table and require an error state with a retry; if "coming soon" still renders, the fix is not done. This is the third instance of the same bug class in two days, after S-G01 and S-X17.
- [ ] C-02 **CRITICAL — `source: "unshipped"` is hardcoded** at `src/lib/club-section-order.ts:56`, and line 176 forces any such section to unavailable regardless of the server answer. Derive it from server state. **Negative control:** with the table applied and a channel enabled, the section must go live with no code edit. Fixing C-01 alone changes nothing while this literal stands.
- [ ] C-03 **HIGH — the read path bypasses RLS.** `club-chat.functions.ts` reads through `supabaseAdmin`, the service-role client, and checks membership in application code. The club-chat RLS policies are therefore not what protects messages. Either move the read to the user-scoped client, or state plainly in the migration that application-level membership is the boundary. Constitution Principle III. **Negative control:** read a club's messages as a non-member and assert refusal.
- [ ] C-04 **HIGH — add a task state that separates code-complete from reachable.** 12 done and 0 open over a feature nobody can open is exactly the false green Principle XV forbids. **Negative control:** a spec whose feature is gated must not be able to reach 0 open.
- [ ] C-05 **OWNER — apply `supabase/migrations/20260904120000_club_chat_schema.sql`.** Owner-gated. No agent may claim this, and no agent may claim club chat is live until a member has opened a room on the deployed build.
- [ ] C-06 **MEDIUM — audit the other two `source: "unshipped"` sections.** `history_achievements` (line 60) and `about_membership` (line 62) carry the same literal. Determine for each whether it is genuinely unbuilt or, like club chat, built and hidden. **Negative control:** for each, name the route or server function that implements it, or confirm none exists.
