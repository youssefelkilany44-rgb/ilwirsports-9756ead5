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

## Defaults applied 2026-10-26 (coordinator), round 2

The owner was not available. The coordinator applied these defaults to the open questions in `spec.md` (O-1..O-3) so the spec chain can continue. The owner may override any of them. Each default is encoded in `spec.md` (Clarifications session, A-2, A-3, FR-038) and marked as a default there.

7. **O-1 Captain sign-off (default, owner may override).** Keep the existing rule. Both captains confirm the sheet, then staff review and publish. A captain may submit their own team's events (scorers, assists, cards). The other captain sees them before confirming. A disagreement goes to staff as a dispute.
8. **O-2 Fair play (default, owner may override).** Fair play = fewest total cards, where a red card counts as three yellow cards. It is a tie-break after head-to-head only. It never changes points, goal difference or goals scored.
9. **O-3 MVP (default, owner may override).** MVP is decided per match, using the existing `league_mvp_votes`. A read-only season board "most MVP awards" is derived from those per-match results. No new voting.

Still open for the owner (not blocking Phase B, which can start on defaults): confirm the exact Veo and Google Photos share-link hosts before the media allow-list is final (plan T004).
