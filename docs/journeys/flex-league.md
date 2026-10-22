# Journey — Flex league (individual ladder)

**Owner lane:** LG · **Spec:** 022 `FR-040`, `FR-042`, `FR-043`, `FR-044` · **Status:** documented
against the shipped route tree and server functions.

A flex league is an **individual ladder**: players join a season, are placed in a
division by rating, arrange their own matches, prove they played by scanning a QR
code, and report the score. The organizer's job is to watch, resolve disputes and
close the season. Nobody schedules anybody.

Every row below names the **route** the player is on, the **server function** that
owns the transition, and the **states** it moves through. States in `code` are the
literal values stored in `flex_matches.status` / `flex_match_results.status`.

---

## 1. Discover and join

| Step | Route | Server function | States |
|---|---|---|---|
| Browse leagues | `/leagues` | — | — |
| Open a league | `/leagues/$leagueId` | — | — |
| **Accept the Code of Conduct** | `/leagues/$leagueId/register/$seasonId` | `joinFlexDivision` (free) or `startFlexEntryCheckout` (paid) | `draft` → `open` → `active` |

The conduct step is **not** a checkbox the browser can skip. The client hashes the
*effective* conduct text — the season's `code_of_conduct_md`, or the default when
the organizer never overrode it — and sends that hash as `conduct_version_hash`.
The server recomputes the hash with `league_conduct_expected_hash()` and refuses
anything else with `[conduct_required]`. Acceptance is a row in
`league_conduct_acceptances`, written through `accept_league_conduct`, keyed to
`auth.uid()` — never to a client-supplied user id.

The same text is rendered on screen (`data-testid="flex-conduct-text"`), so what a
player reads is exactly what is hashed. Entry money is charged by HitPay sandbox
only; the `flex_players` row is written by the webhook, after payment.

## 2. Arrange a match

| Step | Route | Server function | States |
|---|---|---|---|
| Propose a match | `/leagues/$leagueId` (Propose tab) | `proposeFlexMatch` | `proposed` |
| Accept / decline | `/flexmatch/$leagueId/$matchId` | `acceptFlexMatch` / `declineFlexMatch` | `proposed` → `accepted` \| `void` |
| **Reschedule** | `/flexmatch/$leagueId/$matchId` | `rescheduleFlexMatch` | unchanged (`proposed` \| `accepted`) |
| Attach a venue session | `/flexmatch/$leagueId/$matchId` | `attachVenueSession` | `proposed` \| `accepted` |

Acceptance mints the rotating QR token (`qr_token`, 24 h). Only the **opposing**
side may present it, and only in person — `record_flex_scan` refuses the issuing
side (`issuer_cannot_self_scan`), because a code read off the issuer's own device
proves nothing.

**Rescheduling needs both players.** It is two submissions of the same instant:
the first records a pending proposal and notifies the other side; the second —
from the *other* side, carrying the *same* time — applies it. A caller can never
agree to their own proposal, and submitting a different time replaces the pending
proposal rather than overriding the opponent. A match may be moved **twice** at
most (`FLEX_MAX_RESCHEDULES = 2`); every applied move keeps the time it replaced in
the audit row. Once a side has scanned, the match can no longer be moved.

## 3. Prove you played

| Step | Route | Server function | States |
|---|---|---|---|
| "I'm here" (presence claim) | `/flexmatch/$leagueId/$matchId` | `recordMatchAttendance` | — |
| **Scan the QR (the proof)** | `/match/$matchId/verify` | `scanFlexMatchQR` → `record_flex_scan` | `accepted` → `attended` |
| Rotate a lost/expired token | `/flexmatch/$leagueId/$matchId` | `rotateFlexMatchQR` | `accepted` |
| Scan history | `/match/$matchId/scan-audit` | `listMyFlexMatchScanAudit` | — |

"No scan — no score" is a **server** rule, not a UI promise. `reportFlexResult`
re-reads `side_a_scanned_at` / `side_b_scanned_at` and refuses with `scan_required`
unless both are set. A self-attested attendance row never flips a match to
`attended` on its own — only the QR ceremony does.

## 4. Report and settle the score

| Step | Route | Server function | States |
|---|---|---|---|
| Report the score | `/flexmatch/$leagueId/$matchId` | `reportFlexResult` | `attended` → `reported` |
| Confirm | `/flexmatch/$leagueId/$matchId` | `confirmFlexResult` → `confirm_flex_match_result` | `reported` → `confirmed` |
| Dispute (with a counter-score) | `/flexmatch/$leagueId/$matchId` | `disputeFlexResult` | `reported` → `disputed` |
| **Report a walkover** | `/flexmatch/$leagueId/$matchId` | `reportFlexWalkover` | `accepted` \| `attended` → `reported` |
| Organizer resolves a dispute | `/admin/flex-disputes/$matchId` | `organizerResolveDispute` → `finalizeFlexMatchResult` | `disputed` → `confirmed` |
| Auto-confirm after 48 h | cron | `runAutoConfirmStaleFlexResults` | `pending_confirm` → `auto_confirmed` |

The declared winner must be the winner the sets produce — `validateReportedWinner`
runs on the server, because the standings trigger credits the win from
`winner_side` while tallying points off the sets.

**A walkover is a bounded one-sided claim.** Only the side that has a scan may
report (a scan is the one thing a player cannot manufacture from their sofa), and
only in its own favour — the winner of a walkover is the side that turned up. The
result is stored with **zero sets**, which is the honest record of a match that was
never played, and the standings trigger tallies it as 0–0 sets while still awarding
the win from `winner_side`. The absent side may dispute for **48 hours** — the same
clock as an ordinary score — after which the auto-confirm runner settles it. Staff
confirm at any time through the shared `finalizeFlexMatchResult` authority.

Confirming a result fires `trg_flex_standings_glicko_on_confirm_update` →
`flex_apply_confirmed_result`: standings, Glicko-2 ratings and Honours XP all move
in one transaction. Honours points are **5 / 3 / 1 / 0**; a cross-division match
scores half (×0.5) and counts double (×2) for the ladder cap.

## 5. Close the season

| Step | Route | Server function | Result |
|---|---|---|---|
| Close readiness checklist | `/admin/leagues/$leagueId` | `getSeasonCloseReadiness` | blockers listed |
| **Close the season** | `/admin/leagues/$leagueId` | `closeFlexSeason` | season `active` → `completed` |
| Archive the league | `/admin/leagues/$leagueId` | `adminArchiveLeague` | league `archived` |

Closing seeds the top N per division into a real tournament (the Finals) and then
— only once that tournament exists — marks the season `completed`. A failed insert
therefore leaves the season open and the close re-runnable.

Two things the close owes the players:

- **Honours podium.** Per division, not one overall champion: rank 1 becomes a
  `champion` celebration, ranks 2 and 3 are `season_complete` rows carrying their
  rank and points in the payload. Written through the service client, because
  `league_season_celebrations` grants `authenticated` SELECT only and has no INSERT
  policy — the previous client-side insert could never have landed.
- **Frozen standings.** `reportFlexResult`, `confirmFlexResult`, `disputeFlexResult`
  and `reportFlexWalkover` all refuse a `completed` season with `season_closed`, so
  nothing reported afterwards can re-tally the table the Finals draw was seeded
  from.

An organizer may override an unready close, but the override costs a typed season
name and an audit row naming exactly what was outstanding — the counts, not the
word "forced".

---

## Routes this journey touches

`/leagues` · `/leagues/$leagueId` · `/leagues/$leagueId/register/$seasonId` ·
`/leagues/$leagueId/console` · `/flexmatch/$leagueId/$matchId` ·
`/match/$matchId/verify` · `/match/$matchId/scan-audit` ·
`/admin/leagues/$leagueId` · `/admin/flex-disputes` ·
`/admin/flex-disputes/$matchId` · `/tournaments/$tournamentId`
