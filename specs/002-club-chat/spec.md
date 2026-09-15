# Feature Specification: Club Chat

**Feature Directory**: `specs/002-club-chat`
**Created**: 2026-09-01
**Split from**: `specs/001-connected-competition-platform/spec.md` FR-019
**Constitution**: `.specify/memory/constitution.md` v1.2.0
**Status**: Scoped, not sized. No data model exists.

---

## 1. Why this is its own feature

FR-019 in the connected-platform spec required club chat in one line. Club chat is not
one line. It needs a data model, a moderation surface, a retention policy, a
translation pass, and a safety model for blocked and removed members — none of which
exist today.

**Verified absent at `67b6e5aa5`**: no `club_chat` or `club_messages` table in
`supabase/migrations/`, and no club chat route in `src/routes/`. Session chat exists
(`sessions_.$sessionId.chat.tsx`); club chat does not. This is a genuinely new build,
not a gap in an existing one.

Splitting it keeps the connected-platform spec plannable. That spec now carries only
the pointer and the one promise it must honour: §3.1 tells Free users they get "free
community chat", and until this feature ships, that promise is unmet.

---

## 2. Product rules

1. **Members-only by default.** A club's chat is readable and writable only by its
   members unless the owner changes it.
2. **Separate from announcements.** Announcements are one-to-many, owner-authored, and
   public per club settings. Chat is many-to-many. They are different surfaces with
   different permissions and MUST NOT be merged.
3. **Optional.** The owner enables chat. A club with chat disabled shows no chat
   surface at all — not an empty one.
4. **Moderated.** Owners and moderators can remove a message and mute or remove a
   member. Every moderation action is recorded.
5. **Reportable.** Any member can report a message. A report reaches a moderator.
6. **Searchable only within privacy rules.** Chat content MUST NOT appear in public
   search, sitemaps, SEO surfaces, or any unauthenticated read.
7. **Retained per documented policy.** The retention window is written down, shown to
   members, and enforced. An undocumented retention period is a defect.
8. **Translated.** Every label, state, error, and system message resolves through
   `t()` in all seven locales, including RTL.
9. **Safe for blocked and removed members.** A removed member loses access
   immediately. A blocked member does not see the blocker's messages. Neither can be
   re-exposed by search, deep link, notification, or cached history.

### 2.1 Public read-only community feed — later, never the default

A club MAY later enable a public **read-only** community feed. Public two-way chat
MUST NOT be the default and is out of scope for the first release. If the feed ships,
it is a separate visibility mode with its own moderation obligations, not a setting
toggle on members-only chat.

---

## 3. User Scenarios

### US1 — A member talks to their club (P1)
1. **Given** I am a member of a club with chat enabled, **when** I open the club,
   **then** I can read and post.
2. **Given** I am not a member, **then** I see no chat content — and, where the club
   is discoverable, an honest note that chat is for members.
3. **Given** chat is disabled for this club, **then** no chat surface renders.

### US2 — A moderator keeps it safe (P1)
1. A moderator can remove a message, and the removal is recorded with actor, reason,
   and timestamp.
2. A moderator can mute or remove a member, with the same record.
3. A reported message reaches a moderator with the reporter's identity protected from
   the reported party.

### US3 — Removal actually removes (P1)
1. **Given** I am removed from a club, **then** I lose chat access immediately — not
   at next login.
2. **Given** I blocked another member, **then** I do not see their messages anywhere
   in this club, including in quoted replies and notifications.
3. No deep link, notification, cached page, or search result re-exposes content the
   viewer has lost the right to see.

### US4 — I know how long this is kept (P2)
1. The retention window is stated on the chat surface.
2. Messages past the window are gone from the product, not merely hidden.

---

## 4. Functional Requirements

- **FR-001** Club chat MUST be members-only by default.
- **FR-002** Chat MUST be a distinct surface from announcements, with distinct
  permissions.
- **FR-003** Chat MUST be enabled per club by the owner; disabled clubs render no chat
  surface.
- **FR-004** Owners and moderators MUST be able to remove messages and mute or remove
  members, with every action recorded (actor, reason, timestamp, affected records) per
  Constitution Principle XIII.
- **FR-005** Any member MUST be able to report a message; reports MUST reach a
  moderator.
- **FR-006** Chat content MUST NOT be readable unauthenticated, and MUST NOT appear in
  sitemaps, SEO surfaces, or public search.
- **FR-007** A documented retention policy MUST exist, be shown to members, and be
  enforced.
- **FR-008** Every string MUST resolve through `t()` in all seven locales, RTL
  included.
- **FR-009** Removal MUST revoke access immediately; blocking MUST hide the blocked
  party's content in every surface including quotes and notifications.
- **FR-010** Loading, empty, failed, and restricted states MUST be visually distinct
  (Constitution Principle V) and MUST use the `club-sections.ts` model.
- **FR-011** A public read-only community feed MAY be specified later. Public two-way
  chat MUST NOT be the default and is out of scope here.

---

## 5. Success Criteria

- **SC-001** A non-member cannot retrieve a single chat message by any route,
  including direct API access.
- **SC-002** A removed member loses access within one request, not one session.
- **SC-003** A moderator resolves a report without leaving the club surface.
- **SC-004** Every chat string renders in all seven locales with no English fallback.
- **SC-005** Messages older than the stated retention window are unrecoverable through
  the product.

---

## 6. Dependencies

| # | Dependency | Owner-gated |
|---|-----------|-------------|
| 1 | A chat data model and its RLS policies | Yes — migration |
| 2 | A moderation/audit table, or reuse of the existing audit surface | Yes — migration |
| 3 | The club settings toggle from `specs/001-connected-competition-platform` FR-110 step 8 | No |
| 4 | Retention policy decision (duration) | Yes — product decision |

---

## 7. NOT DONE

- **This feature is not sized.** No data model, no RLS design, no moderation surface
  design, no retention duration chosen. Everything above is product rules, not a plan.
- No `plan.md` or `tasks.md`. `/speckit.plan` has not run.
- The retention window is unspecified — FR-007 requires *a* documented policy and does
  not choose one. That is a deliberate open decision, not an oversight.
- Whether moderation reuses the existing staff audit surface or needs its own is
  unresolved.
- No code, no migration, no test, no commit.

---

## Addendum 2026-09-01 — a false front end shipped before this backend

Recorded so the sequencing mistake is not repeated, and so nobody reading this spec
believes club chat was merely "unstarted".

`src/routes/clubs_.$clubId.room.tsx` shipped a complete-looking club chat over a schema
with **no club chat table**. It carried four separate fabrications:

1. A message composer whose `<input>` had no `value`/`onChange` and whose Send button had
   no `onClick`. Every message a member typed was **silently destroyed** — no error, no
   feedback — beneath copy reading *"Drop a message below — your crew will see it the
   moment they open ILWIR."*
2. A pulsing **"Live"** badge over that non-existent feed.
3. An online count computed as `Math.round(member_count * 0.18)`, rendered as
   *"N online"* and *"N active"*. Invented, with no presence source.
4. A hardcoded chip reading *"Tactical room · Live · 4 talking"* for a feature that does
   not exist.

All four were removed under `specs/004-ilwir-experience-expansion/` FR-E01, and
`src/test/club-room-honest-state.test.ts` now fails the build if any returns. The route
still serves its **real** content: crest, member count, announcements, the pinned
announcement, and rankings.

**The constraint this places on 002**: when club chat is built, the surface comes back
only once messages actually persist. A "Live" indicator requires a real presence source,
and a composer requires a real destination. Principle V and Principle IX.

## Addendum 2026-09-07 (Lane E) — closure of the honest-state packet

- **T010–T013 / T015**: closed by `src/test/club-room-honest-state.test.tsx`
  (5 cases, green): no textbox, no Send control, no "Live" text, no
  delivery-promising copy; announcements + rankings still render (route not gated).
- **T014**: the three honest-state strings resolve in all seven locales —
  asserted behaviorally per locale in the same file (raw-key leak check).
- **T016**: closed by `src/test/no-unbound-submit-controls.test.tsx` — no
  `whileTap` submit control without a bound handler across the club/session
  surfaces (`type="submit"` inside `<form onSubmit>` counts as bound;
  `motion.div` wrapping a bound `Link` is decoration, not a violation).
- **C-01**: fixed in `src/lib/club-chat.functions.ts` via exported
  `resolveChannelReadState` (select/provision errors -> `{status:"error",
  reason:"schema"}`), proven by `src/test/club-chat-schema-failure.test.ts`
  (6 cases + negative control), and wired in `src/routes/clubs.$clubId.chat.tsx`
  so `status === "error"` renders the failed state with retry instead of
  falling through to the empty feed.
- **C-02**: already closed before this pass — `club_chat` carries
  `source: "live"` and `src/test/club-chat-section-integration.test.tsx`
  pins position 11 / member authority / ready-for-members.
- **C-06 audit** (the other two `source: "unshipped"` sections):
  - `history_achievements` — genuinely unbuilt. No club-level history component
    exists; `src/routes/clubs.$clubId.tsx` renders null for the slot with an
    explicit "no component yet" comment. League honours surfaces
    (`HonoursPodium`, Flex shells) are league-scoped and do not back this slot.
  - `about_membership` — genuinely unbuilt. No component, route, or server
    function implements it.
  - Neither is built-and-hidden; both literals stay until the features exist.
- **C-03**: closed in the source tree. `getClubChatMessages` now uses the
  request-scoped client for membership, club access, blocks, message rows, and
  mute state. The service role remains only for bounded channel control-plane
  metadata/provisioning and display-only profile columns; it never reads chat
  messages. `club-chat-rls-defence-in-depth.test.ts` and the Wave 1 handler
  tests pin that boundary, including the outsider negative control.
- **C-05**: untouched and owner-gated. The migration is not applied in the
  live project, so deployed reachability remains unproven.
