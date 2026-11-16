# Spec036 R183 — NEW club-chat screenshot annotation A190 (17 November 2026 MYT)

## Owner evidence
Screenshot of `https://ilwirsports.app/clubs/222ba8e7-4e26-4308-82dc-020cfd3032e8/chat`, 490×814 mobile: chat header displays club name and 90-day retention notice, an enormous empty-state transcript, and the composer appears hidden/cut off behind the fixed global bottom tab bar. Owner: club chat looks unprofessional, ask to show club member roles and identify who is who; preserve other annotation groups and no AI slop. New distinct owner annotation **A190**, following A183–A189; do not double count.

## Confirmed root causes / read-only production facts
- Global `src/routes/__root.tsx` hides bottom navigation for session chat, DMs and `/clubs/:id/room`, but forgot `/clubs/:id/chat`. That route itself uses `h-[100dvh]` with a bottom sibling `<ChatMessageComposer>`; the global fixed nav overlays the input in mobile screenshot. `isChatSurface` already suppresses footer/Playbook for both club chat and club room.
- Production read-only for this exact club: **1 owner and 6 members**, one enabled chat channel, **0 non-deleted messages**. The empty feed is correct; the obscured composer and lack of role identity are not. No messages were sent/deleted and no memberships modified.
- `getClubDetail` already fetches authenticated caller-scoped `club_members(user_id,role,profiles)` with `sections.members` error separation and exposes `club.owner_id`. `club_role` enum is **owner/admin/member**. Reuse this data; don't invent captain/moderator roles or add privileged client access.
- `getClubChatMessages` keeps real authenticated RLS, retention cutoff, blocking and mute rules, sender identity and existing moderation; leave all intact.

## R183 implementation
- **Composer visibility:** add `/clubs/:clubId/chat` to central `hideBottomNav` full-screen chat list, preserving navigation elsewhere. Use one min-height-0 chat scroller and non-shrinking composer with safe-area padding. No overlapping double navigation.
- **Header hierarchy:** club name primary, 'Club chat · N members' secondary. Long 90-day retention info uses its own quiet, legible row rather than colliding with the title on 320/375/490px.
- **Verified member roles:** only if club members section is truly `ready` and chat itself is `status === 'ok'`, show a 44px Members button, accessible bounded panel with member avatar, name, and role. Sort owner, admin, member. When messages exist, display role badges only when backed by roster/club owner evidence. No fake roles and no full private roster exposed to a non-member; keep server-side membership/RLS checks authoritative.
- **Touch/empty states:** preserve five server/client states (loading, error with retry, restricted, disabled, empty/populated); empty state points to the reachable composer. Message actions remain available on touch, not only CSS hover; keyboard focus, clear buttons and retained chat/send/moderation behavior.

## Quality evidence / open gates
- [x] Eight existing club chat test suites plus R183 focused checks: 50/50 PASS before rebase; repeat after final changes. Existing RLS tests guard unauthorized reads and writes.
- [x] Studied PC skill sources `design-ux-architect`, `frontend-a11y`, `wb-expert-senior-developer`, `wb-expert-webapp-testing-expert`; relevant public UI/UX Pro Max guidance https://github.com/nextlevelbuilder/ui-ux-pro-max-skill and official WhatsApp Group member tags announcement (7 Jan 2026): https://about.fb.com/news/2026/01/whatsapp-group-chats-member-tags-text-stickers-event-reminders/. This is design inspiration only; no copyrighted interface copied or styling system replaced.
- [ ] Protected full 8 GB TypeScript / main guard, diff review, PR merge, exact Lovable SHA and custom domain `x-deployment-id` release proof.
- [ ] Real authorized mobile 320/375/414/490/desktop and keyboard-open browser proof that composer is reachable and roles are correct; QA email account earlier stayed on login, so don't label visual QA passed.
- [ ] Wider Spec036 groups including A001–A189, authenticated Requests/live support/FCM/email and membership Playbook cross-device sync remain tracked, not silently completed.

### Additional auth/caching hardening found during review

- Protected TypeScript initially rejected direct `clubDetail.club.name/owner_id` because its generated spread return type does not expose those fields. Fixed with explicit runtime type checks rather than unsafe assumptions.
- Scoped `[club-detail, clubId, actorId]` and `[club-chat, clubId, actorId]` query keys to the signed-in account and guarded late reads with `readForSessionActor`. Suppressed private roster when identity is absent and reset open roster drawer when the account changes. No service-role client queries.
- Repeated **56/56 focused tests across 9 suites**, including the protected auth A→B→A race suite, passed after these changes. Full protected 8GB TS/pre-push gate must pass again on final branch before release.
