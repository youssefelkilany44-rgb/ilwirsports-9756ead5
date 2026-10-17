# PRD — Clubs

**Owning specs**: 002, 008, club-model, club-page-rebuild | **Status**: shipped
**Code anchors**: `src/routes/_tabs.clubs.tsx`, `src/routes/clubs.$clubId.tsx`, `clubs_.$clubId.manage.tsx`, `clubs_.$clubId.chat.tsx`, `clubs_.$clubId.room.tsx`, `clubs_.$clubId.teams.new.tsx`, `admin.clubs.tsx`

## 1. Goal

A club is a player's home: membership, chat, announcements, teams, and the gateway into league competition.

## 2. Users

Club owner, club admin, member, visitor, ILWIR staff.

## 3. Journeys

- Visitor: discover club → view public page → request/join.
- Member: chat, room, announcements, team roster, club sessions.
- Owner: create club (`/clubs/new`) → manage members/roles → create teams → register a team into an ILWIR-owned league season.
- Staff: moderate, feature (perk `clubs.featured` is UNBUILT → "Coming soon").

## 4. Requirements

- CL-1 Club roles scoped to the club; never grant platform admin.
- CL-2 Official competitions are owned by ILWIR staff (Constitution XIII); clubs register, never own official seasons.
- CL-3 Chat realtime attribution correct per sender (spec 020 I3 lesson).
- CL-4 Club pages show only public member fields.

## 5. Metrics

Club join rate from club page; 30-day active members per club; teams registered per season.

## 6. Open items

- `clubs.featured` perk build (membership).
- Club store collections (`collection_id`/`club_id` on products exists; storefront per club = future).
