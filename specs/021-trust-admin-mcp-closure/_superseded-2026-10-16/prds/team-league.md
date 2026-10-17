# PRD — Team League

**Owning specs**: 003, 008, 015 | **Status**: shipped
**Code anchors**: `src/routes/leagues.index.tsx`, `leagues.$leagueId.tsx`, `leagues.$leagueId.console.tsx`, `leagues.$leagueId.register.$seasonId.tsx`, `leagues_.$leagueId.team.$teamId.tsx`, `leagues.new.tsx`, `admin.leagues.*`; Team standings RPC/trigger

## 1. Goal

ILWIR-run official club-team competition: seasons, fixtures, results, standings, with clubs registering teams and staff operating the console.

## 2. Users

Club owner/captain, team players, league organiser (ILWIR staff), visitor/fan.

## 3. Journeys

- Captain: club → create team → register for season (`/leagues/$id/register/$seasonId`) → roster lock → fixtures.
- Staff: create league/season → approve registrations → schedule → record results in console → standings → close season.
- Fan: league page → fixtures/results/standings → team page.

## 4. Requirements

- TL-1 Official leagues owned by ILWIR staff only (Constitution XIII).
- TL-2 Team standings use Team RPC/trigger; separate from Flex.
- TL-3 Result entry audited; corrections audited with reason.
- TL-4 Registration fees (if any) only when a payment rail exists (Constitution X).

## 5. Metrics

Registered teams per season; fixtures played on schedule ≥ 90%; standings freshness < 5 min after result.

## 6. Open items

- Paid registration rail (HitPay LIVE dependency).
- Public match-day checklist page (MCP `get_match_day_checklist` exists).
