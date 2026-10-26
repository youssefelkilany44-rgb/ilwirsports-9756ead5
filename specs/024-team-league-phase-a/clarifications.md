# Spec 024 clarifications — owner answers (2026-10-26)

1. **Who creates a league.** Now: ILWIR staff only. Clubs can JOIN a league with their own club team (or a player can
   create a team). Add an admin toggle "Clubs may create leagues" (default OFF); when ON, a club can create a league,
   and it goes live only after staff approve it — in the admin panel or through Staff Lens.
2. **Who enters results/stats.** Each team captain enters their own team's events (scorers, assists, cards, MVP vote)
   after the match; ILWIR staff review and publish; staff can edit anything. (Reuse the existing sheet_status flow:
   captains submit → staff review → confirmed; disputes go to staff.)
3. **Match detail.** Like futbola: score, goal timeline, scorers/assists/cards, MVP, lineups, plus links to full match
   video, Veo and a photo gallery. No shots/possession stats.
4. **Admin.** Yes: a League Admin sub-panel per league with a scoped "league staff" role (setup, teams, fixtures,
   results, disputes, media, close) that ILWIR can grant without full admin rights.

Still open (ask in Phase A if needed): video hosting (pasted YouTube/Veo URL vs upload), tie-break order.

## Defaults applied 2026-10-26 (coordinator)

These defaults were applied by the coordinator. The owner may override any of them.

5. **Match video, Veo and gallery (default, owner may override).** Pasted URLs only (YouTube, Veo, Google Photos and similar). No uploads. Stored as https links per fixture in a new table, with a host allow-list set in plan.
6. **Tie-break order (default, owner may override).** Points → goal difference → goals scored → head-to-head → fair play (fewest cards) → staff decision. Current code implements points → GD → GS → head-to-head (optional index) → name. Fair play and staff decision are not implemented yet (see spec.md A-2 and O-2).
