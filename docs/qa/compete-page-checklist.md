# Compete page — pre-release QA checklist

Quick smoke list. Run on a real device when possible (mobile viewport, 360–414px wide).

## Signed-out
- [ ] `/compete` renders hero (`Leagues · Tournaments · Ladder`) without redirecting to `/auth`.
- [ ] Bento hub shows three tiles: Flex Ladder, Team Leagues, Tournaments.
- [ ] Team Leagues tile is visibly disabled, shows `Next season`, and has tooltip `Team Leagues launches next season — solo Flex Ladder is live now.`
- [ ] Tournaments tile navigates to `/tournaments`.
- [ ] No "Your next match" / "Your division" cards shown.
- [ ] No "Create league" / "Create tournament" buttons (anon = not organizer).

## Signed-in, not enrolled (`snapshot.myPlayer` is null)
- [ ] Personal-cards skeleton (2 cards) appears during initial fetch.
- [ ] After fetch, dashed empty-state card appears with copy: `You're not in a division yet`.
- [ ] CTA `Join a division` links to `/leagues`.
- [ ] `Start a league` button shows only when the viewer can organize.

## Signed-in, enrolled
- [ ] "Your next match" card renders with opponent / scheduled time / venue when present, else `No upcoming matches`.
- [ ] "Your division" card shows division code, `#rank`, and `Rating <n>`.
- [ ] Refresh button (top-right of next-match card) is enabled.

## Refresh flow
- [ ] Single click → `Updating…` status appears below the card.
- [ ] On success → `Updated just now`, auto-clears after ~2.5s.
- [ ] Rapid double/triple-tap fires the network request **once** (tap-lock + `isSnapFetching` guard).
- [ ] Button is disabled (and spinner spins) while fetching.
- [ ] On failure: previous next-match data stays visible; status shows `Couldn't refresh`; toast `Couldn't refresh your compete snapshot` appears with the error message and a single dedupe id (no toast stacking on repeat retries).
- [ ] Failure also reports to `report_client_error` with `source = compete.refresh-snapshot` and context: `userId`, `hasPriorSnapshot`, `divisionCode`, `online`, `netType`, `ua`, `ts`.

## Missing snapshot (server returns null/204)
- [ ] Empty-state card renders (same as "not enrolled" path).
- [ ] No personal cards stuck in skeleton state.

## Copy / wording parity
- [ ] Team Leagues label, tile copy, and tooltip all say `Next season` / `next season` — no `Coming soon`, no `Soon`.
- [ ] Section heading `Club competitions` (not "Community competitions").
