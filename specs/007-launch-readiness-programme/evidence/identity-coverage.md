# Identity marker coverage — SB-16

Task: SB-16 / 007 T059 / 022 T302 (FR-026). Scope: record where `AvatarTier` and `VerifiedTick` appear and do **not** appear across chat, rosters, leaderboards, search and notifications, with a `file:line` for each row.

Method: static source inventory at worktree HEAD `cc03b3972` (`git rev-parse HEAD`), plus the scoped negative control recorded at the end. No browser, no live database and no deployed build was inspected, so this document makes **no claim about rendered production behaviour** and no claim about any particular user's verification status.

## Marker definitions

| Marker | Source of truth | Notes |
|---|---|---|
| `AvatarTier` | `src/components/identity/AvatarTier.tsx:1-14` | Tier ring only. Docblock: "`tier` is NEVER used for gating. It is a presentation hint only." Renders **no** verified tick. |
| `VerifiedTick` | `src/components/identity/VerifiedTick.tsx:1-6` | The badge itself. Docblock: "Surfaces opt-in by passing `verified` (and optionally `variant`) to `TierName`, or rendering this directly." |
| `TierName` (seam) | `src/components/identity/TierName.tsx:40-42` | `const tick = verified ? <VerifiedTick ... /> : null` — the only automatic path from a `verified` boolean to a tick. |
| `PlayerChip` (wrapper) | `src/components/identity/PlayerChip.tsx:73-102, 128, 142-158` | Accepts `verified?: boolean \| null` (`:79`), forwards it to `TierName` (`:156`), renders `AvatarTier` (`:142`). |

A surface "has VerifiedTick" only if it renders `VerifiedTick` directly **or** passes a `verified` value into `TierName`/`PlayerChip`.

## Coverage table

| Surface | Location | AvatarTier | VerifiedTick | Evidence |
|---|---|---|---|---|
| **Chat — group message bubble** | `src/components/chat/ChatBubble.tsx` | **YES** | **YES** | `AvatarTier` at `:125-132` (group, not mine, `showAvatar`). `TierName` at `:139-143` with `verified={!!msg.profiles?.is_verified}` (`:142`), `verifiedSize="xs"` (`:143`). Documented PlayerChip exception at `PlayerChip.tsx:24-28`. |
| **Chat — inbox / DM row** | `src/routes/_tabs.chats.tsx` | **YES** (DM rows only) | **YES** (DM rows only) | DM branch renders `AvatarTier` at `:392-400`; non-DM (session/club) rows fall back to a plain `Avatar` at `:402-410`. DM name uses `TierName` at `:420-425` with `verified={!!row.otherVerified}` (`:424`). `otherVerified` is projected from `prof.is_verified` at `src/lib/chat-inbox-projection.ts:75`, declared at `:25`. |
| **Chat — universal search results** | `src/routes/_tabs.chats.tsx` | **YES** | **NO** | `PlayerChip` at `:633-652` passes `tier={asDisplayTier(p.display_tier)}` (`:638`) but **no `verified` prop**. `ChatSearchPlayer` has no `is_verified` field (`src/lib/chats-search.functions.ts:18-28`); the select list is `id, display_name, username, avatar_url, display_tier` (`:73-76`), so the mapper at `:167-178` cannot carry verification. |
| **Rosters — session participant pills** | `src/components/sessions/SessionDetailParts.tsx` | **YES** | **YES** | `AvatarTier` at `:565-572`. Inline `VerifiedTick` gated on `p.profiles?.is_verified` at `:575`. |
| **Rosters — session host row (host console)** | `src/routes/sessions_.$sessionId.host.tsx` | **YES** | **YES** | `AvatarTier` at `:1220-1227`; `VerifiedTick` at `:1232` gated on `variant` from `getVerifiedVariant(hostProfile)` (`:1214`). |
| **Rosters — host-console player row** | `src/routes/sessions_.$sessionId.host.tsx` | **YES** | **YES** | `AvatarTier` at `:1321-1328`; `VerifiedTick` at `:1332` gated on `variant` from `getVerifiedVariant(p.profiles)` (`:1277`). |
| **Rosters — public session page host card** | `src/routes/sessions.$sessionId.tsx` | **YES** | **YES** | `AvatarTier` at `:1419-1425`; `VerifiedTick` at `:1435-1438` gated on `(hostProfile as any).is_verified`. |
| **Rosters — club roster** | `src/components/clubs/detail/Roster.tsx` | **YES** (via PlayerChip) | **NO** | `PlayerChip` at `:81-87` passes `tier={(m.profiles as any)?.display_tier}` (`:85`) with **no `verified` prop**; `grep -c verified` = 0. |
| **Rosters — league team roster** | `src/components/leagues/RosterBoard.tsx` | **NO** | **NO** | Roster rows at `:198-215` render a shirt-number block (`:200-202`), plain name text (`:205`) and a captain crown (`:206-208`); no avatar component. Opening-tag counts `AvatarTier=0`, `VerifiedTick=0`, `PlayerChip=0`, `TierName=0`. |
| **Rosters — lineup pitch** | `src/components/lineup/LineupPitch.tsx` | **YES** | **NO** | `AvatarTier` at `:196-202`; `grep -c verified` = 0. |
| **Rosters — RSVP facepile** | `src/components/sessions/RsvpCard.tsx` | **YES** | **NO** | `AvatarTier` at `:439-448` (24px facepile, `noOpen`); `grep -c verified` = 0. |
| **Rosters — participant action sheet** | `src/components/sessions/ParticipantActionSheet.tsx` | **YES** | **NO** | `AvatarTier` at `:232-239` in the drawer title. The only `verified` matches are the words "verified check-in" in copy at `:111` and `:126`, not a marker. |
| **Rosters — host attendance overview** | `src/components/sessions/HostAttendanceOverview.tsx` | **YES** | **NO** | `AvatarTier` at `:191-198` (18px); `grep -c verified` = 0. |
| **Rosters — your-team callout** | `src/components/sessions/YourTeamCallout.tsx` | **YES** | **NO** | Captain `AvatarTier` at `:171-177`; member `AvatarTier` at `:190-196`; `grep -c verified` = 0. |
| **Leaderboards — main board rows** | `src/routes/leaderboards.tsx` | **YES** (via PlayerChip) | **YES** | `PlayerChip` at `:322-330` with `verified={r.is_verified}` (`:327`). `LeaderboardRow.is_verified: boolean` at `src/lib/leaderboards.functions.ts:31`; populated at `:134`, `:223`, `:407`, each `visible ? !!p?.is_verified : false`, so a non-public profile is forced to `false`. |
| **Leaderboards — Home leaderboard card** | `src/components/home/HomeLeaderboardCard.tsx` | **NO** | **NO** | The card renders a trophy tile, a rank sentence (`:91-96`) and a movement arrow (`:98-101`); it shows *my rank*, not a player identity row. All four opening-tag counts are 0. The backlog note "HomeLeaderboardCard not in the AvatarTier user list" is confirmed correct. |
| **Leaderboards — Home top movers rail** | `src/components/home/HomeTopMoversRail.tsx` | **YES** | **YES** | `AvatarTier` at `:41`; `TierName` at `:49-54` with `verified={m.is_verified}` (`:53`). Documented PlayerChip exception at `PlayerChip.tsx:29-34`. |
| **Search — universal player search** | `src/routes/_tabs.chats.tsx` | **YES** | **NO** | See the chat-search row: `PlayerChip` at `:633` with no `verified`, and no `is_verified` in the projection (`chats-search.functions.ts:18-28, 73-76, 167-178`). |
| **Search — league roster candidate search** | `src/components/leagues/RosterBoard.tsx` | **NO** | **NO** | Result rows at `:171-177` are name + `@handle` text only. Backing query selects `id, display_name, username, avatar_url` (`src/lib/league-roster.functions.ts:527`) and returns the same four fields (`:537-543`) — no `display_tier`, no `is_verified`. |
| **Search — league registration player search** | `src/routes/leagues.$leagueId.register.$seasonId.tsx` | **NO** | **NO** | Result buttons at `:344-364` render `display_name`/`username` text only (`:357-362`). `searchTeamRegistrationCandidates` selects `id, display_name, username, avatar_url` (`src/lib/leagues.functions.ts:289-294`) — no tier, no verification. |
| **Notifications — delivered history rows** | `src/routes/notifications.tsx` | **NO** | **NO** | `notification_history` select at `:106` is `id,title,body,url,category,delivered_at,opened_at,clicked_at,campaign_id`; `notifications` select at `:112` is `id,type,title,body,link,created_at,read_at`. Rows render a category icon (`iconFor(row)` at `:320`, defined `:56-70`), then `row.title` (`:329`) and `row.body` (`:332`). Neither source table carries a notifying-actor column: `src/integrations/supabase/types.ts:5518-5534` (`notification_history`) and `:5572-5581` (`notifications`). |
| **Notifications — embedded friend-request card** | `src/components/social/FriendRequestsCard.tsx` | **YES** (via PlayerChip) | **YES** | `PlayerChip slot="avatar"` at `:94-101`; `PlayerChip slot="name"` at `:108-116` with `verified={r.is_verified}` (`:114`). Embedded in the notifications route at `src/routes/notifications.tsx:252` (import `:28`). This is social-request UI, **not** a delivered history row. |

## Recommendation (Q9 input — no code changed here)

- **Leaderboards: YES — already satisfied, keep it.** `src/routes/leaderboards.tsx:327` passes a real `r.is_verified`, and `src/lib/leaderboards.functions.ts:134/223/407` forces `false` for non-public profiles, so the tick is both present and privacy-safe. No change requested.
- **Notifications: NO — do not add a tick.** The delivered-history projection (`src/routes/notifications.tsx:106,112`) has no notifying-actor column and neither backing table has one (`types.ts:5518-5534`, `:5572-5581`). A badge there would have no row-level identity truth to qualify; adding one would mean inventing an actor. The friend-request card is the only identity-bearing element on that screen and it already renders the tick correctly.
- **Search: gap, owner decision needed.** Both search surfaces drop verification at the query, not the render: `chats-search.functions.ts:73-76`, `league-roster.functions.ts:527` and `leagues.functions.ts:291` never select `is_verified`. Closing this is a production change (query + type + render) and stays with Q9.
- **Roster variants: gap, no recommendation.** `Roster.tsx:81-87`, `LineupPitch.tsx:196`, `RsvpCard.tsx:439`, `ParticipantActionSheet.tsx:232`, `HostAttendanceOverview.tsx:191` and `YourTeamCallout.tsx:171,190` all render `AvatarTier` without a tick. Session participant pills and host rows already show one (`SessionDetailParts.tsx:575`, `sessions_.$sessionId.host.tsx:1232,1332`), so the inconsistency is real but is a product call, not a defect this audit resolves.

## Negative control

Same pattern set — `AvatarTier|VerifiedTick|PlayerAvatar|PlayerChip|TierName|is_verified|display_tier|avatar_url|actor_id|sender_id|profile` — applied to both scoped notification files and to a known-positive control:

```
grep -c -E "…" src/routes/notifications.tsx            → 0
grep -c -E "…" src/components/notifications/*.tsx      → 0, 0, 0
grep -c -E "…" src/routes/leaderboards.tsx  (control)  → 6
```

The zero on the notification surface therefore discriminates: the same expression finds six matches on a file that does carry identity markers. `src/components/notifications/` contains only `NotificationListSkeleton.tsx`, `PushPromptBanner.tsx` and `PushSubscribeCard.tsx` — no row renderer lives there.

## Limits

- Static inventory only. No browser, live database, deployed build, screenshot or DOM measurement was inspected; every "renders" statement means "the JSX at the cited line renders it".
- Per-file marker counts used opening tags (`<AvatarTier`, `<VerifiedTick`, `<PlayerChip`, `<TierName`). `grep -c verified` is a secondary signal only and matches the words "verified check-in" in two `ParticipantActionSheet.tsx` copy strings, which is why that row is called out explicitly.
- Search results and database rows vary at runtime; nothing here asserts a particular user's verification status.
