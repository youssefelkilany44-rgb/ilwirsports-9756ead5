# Membership reflection inventory (2026-09-04)

## Verdict

The current-user membership contract is now fail-closed in the client and in
the server-side tier-gated paths changed in this round. A failed
`get_active_membership_tier` read returns an unavailable state; it is not
converted into a confirmed `free` label, discount, entitlement, or paid
feature claim.

This is local proof plus an inventory. It is **not** live seeded-account proof:
there is no owner-authorized QA Pro credential in this worktree, so I did not
sign in, write live data, or claim that a purchased tier has been observed on
every deployed surface.

## Canonical authority

| Boundary                                | Source of truth                                                        | Failure behavior                                                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Current-user browser state              | `useMembership()` → `getMyMembership()` → `get_active_membership_tier` | `tier: null`, `isResolved: false`, `isError: true`; cache is populated only after an `ok` result                   |
| Current-user server gating              | `resolveActiveMembershipTier()` / `requireTier()`                      | returns `{ ok: false }` or throws; callers changed here refuse the gated write/read                                |
| Membership detail (period/cancel state) | `getMyMembershipDetail()` reads the caller's `memberships` rows        | errors throw; banner/billing surfaces show no paid claim or neutral state                                          |
| Checkout confirmation                   | `confirmMembershipCheckoutReturn()` result                             | URL/query tier is not trusted; an invalid/missing paid tier remains pending                                        |
| Public/other-player display             | `profiles.display_tier` projection                                     | presentation-only; null is now rendered as unknown/unavailable in the identity card rather than a cached Free tier |

Legitimate Free remains distinguishable from an unavailable read: the RPC may
return `null` with no error for a real Free account, which normalizes to
`{ ok: true, tier: "free" }`. An RPC error or thrown transport failure is the
negative control and never has that shape.

## Current-user surface inventory

The following surfaces read the canonical hook or a server function that now
uses the canonical resolver. A seeded Pro account must show the same `pro`
value/entitlements on all of them before this can be marked production-proven.

| Surface                     | File(s) / route                                                                                                                                                                                                          | Read and visible effect                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Profile identity            | `src/routes/_tabs.profile.tsx`, `src/components/profile/PlayerCard.tsx`                                                                                                                                                  | Hero ring/name and Player Card are rendered only after the hook resolves; streak/attendance values are separate canonical metrics               |
| Profile membership entry    | `src/components/membership/MembershipEntry.tsx`                                                                                                                                                                          | profile card, header chip, inline banner, settings target; unresolved/error state hides the tier claim                                          |
| Membership lifecycle banner | `src/components/membership/MembershipBanner.tsx`                                                                                                                                                                         | paid welcome/CTA content is gated by the canonical resolved tier; detail data supplies period state, not entitlement authority                  |
| Membership pages            | `/membership`, `src/routes/membership.overview.tsx`, `src/routes/membership.billing.tsx`, `src/routes/membership.playbook.tsx`                                                                                           | plan comparisons, current plan, billing status, and Playbook access use resolved hook state; unresolved state is neutral                        |
| Checkout and orders         | `src/components/store/Cart.tsx`, `src/components/store/Checkout.tsx`, `src/routes/checkout.success.tsx`, `src/routes/orders.tsx`                                                                                         | member pricing/discount/shipping and savings are withheld from presentation until resolved; order creation already refuses unverifiable pricing |
| Store member components     | `src/components/membership/MemberPrice.tsx`, `MemberFeeDiscount.tsx`, `EarlyAccessGate.tsx`, `EarlyAccessGreeting.tsx`, `PlaybookPill.tsx`                                                                               | regular/neutral state on a failed read; no Free or Pro upsell claim is emitted from an unavailable read                                         |
| Feature/perk gates          | `src/components/feature/PerkGate.tsx`, `src/components/sessions/AiConfirmCallsPanel.tsx`, `src/components/sessions/host/FixturesBody.tsx`, `src/lib/session-arena.functions.ts`, `src/lib/session-fixtures.functions.ts` | locked controls do not grant access on a failed read; neutral status is used where the user would otherwise see an entitlement decision         |
| Clubs                       | `/clubs/new`, `/clubs/:clubId/teams/new`, `/clubs/:clubId/manage`                                                                                                                                                        | client hints and server cap checks use resolved state; server create-cap failure refuses rather than assuming Free                              |
| League entry                | `/leagues/:leagueId/register/:seasonId`, `src/lib/leagues.functions.ts`                                                                                                                                                  | entry discount, priority, and featured flags use the same resolved tier; unverifiable pricing refuses before insert                             |
| League detail               | `/leagues/:leagueId`, `src/components/leagues/flex/FlexLeagueShell.tsx`                                                                                                                                                  | current-user tier is nullable; rank-up/standings presentation does not invent a tier when unresolved                                            |
| Flex profile                | `src/components/flex/FlexProfileSection.tsx`                                                                                                                                                                             | viewer Pro rating-history access uses `useMembership`; failed status hides the Pro teaser and shows an unavailable message                      |
| Player identity surfaces    | `src/components/identity/PlayerQuickSheet.tsx`, `EliteIdentityCard.tsx`, `IdentityStatsStrip.tsx`                                                                                                                        | self uses the canonical hook; other-player cards use the public projection; null is labelled unavailable, not Free                              |
| Player-card export          | `src/components/identity/PlayerCardExportSheet.tsx`                                                                                                                                                                      | self export waits for canonical tier; a cache miss does not create a Free artwork or analytics claim; staff preview remains explicit override   |
| Root hydration              | `src/routes/__root.tsx`                                                                                                                                                                                                  | hydrates the same hook/cache; it is not an independent tier source                                                                              |
| MCP own-player tools        | `src/lib/mcp/tools/get-my-progress.ts`, `get-my-profile.ts`, `get-my-profile-summary.ts`                                                                                                                                 | own tier is read through `get_active_membership_tier`; profile `display_tier` is no longer the authority                                        |

## Server-side tier readers audited

These are not browser labels, but they can change what a user is allowed to do
or what price is written. The changed paths now stop on an unavailable tier:

`src/lib/orders.functions.ts` (existing fail-closed order pricing),
`src/lib/commission.ts`, `src/lib/clubs.functions.ts`,
`src/lib/leagues.functions.ts`, `src/lib/tournament-registrations.functions.ts`,
`src/lib/sessions-mine.functions.ts`, `src/lib/sessions.functions.ts`,
`src/lib/bland-calls.functions.ts`, `src/lib/bland-call-now.functions.ts`,
`src/lib/membership-gates.functions.ts`, `src/lib/player-insights.functions.ts`,
`src/lib/user-streaks.functions.ts`, `src/lib/referral.functions.ts`,
`src/lib/session-arena.functions.ts`, `src/lib/session-fixtures.functions.ts`, and
`src/routes/api/public/hooks/session-reminders.ts`.

The exception is intentional for display-only staff/admin and other-player
projections. These still read a snapshot or public profile projection and do
not establish the current user's entitlement: `src/lib/staff-surfaces.functions.ts`,
`src/lib/admin.functions.ts`, `src/routes/admin.competitions-queue.tsx`,
`src/routes/admin.orders.$id.tsx`, `src/routes/admin.payouts.tsx`,
`src/lib/order-customer-tier.ts`, `src/lib/player-identity.functions.ts`,
`src/lib/discovery.functions.ts`, `src/lib/home.functions.ts`,
`src/lib/leaderboards.functions.ts`, `src/lib/social.functions.ts`,
`src/lib/social-extras.functions.ts`, `src/lib/rsvp.functions.ts`,
`src/lib/public-league-teams.ts`, `src/lib/session-wrapup.functions.ts`,
`src/components/clubs/ClubMemberRow.tsx`, `src/components/clubs/ClubXpStandings.tsx`,
`src/components/chat/ChatBubble.tsx`, `src/components/home/HomeTopMoversRail.tsx`,
`src/components/sessions/YourTeamCallout.tsx`, `src/components/tournaments/LeaderboardList.tsx`,
the flex-league feed/celebration components, and the public `/u/:handle`
surface. Their projection can be stale until the membership display sync runs;
that is a separate data-consistency proof and is not treated as current-user
entitlement proof here. Staff Lens now renders an unavailable state when its
membership snapshot query errors; Arena and Fixtures use the canonical resolver
because their tier controls access rather than merely decorating another user.

## Local proof and negative control

`src/test/membership-reflection.test.tsx` renders one synthetic Pro fixture
across the profile/header, member price, fee discount, and tier-badge surfaces.
The same test renders a failed `{ ok: false }`-equivalent hook state and asserts
regular price plus no `Free`, `Go Pro`, `Pro saves`, `Pro member price`, or
membership badge. `src/test/player-card-streak-consistency.test.tsx` also
asserts that the Player Card shows a neutral membership-unavailable state
instead of a Free/upgrade claim.

These tests exercise the UI with deterministic fixtures. They do not prove a
real account, browser session, deployed URL, database RPC, or membership sync.

## Local browser smoke (not production proof)

I opened the local development route `http://127.0.0.1:8080/membership` while
signed out and measured the rendered DOM rather than relying on a screenshot:

| Viewport         | `scrollWidth` / `clientWidth` | Measured elements                                                                                                             |
| ---------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Desktop 1280x720 | `1274 / 1274`                 | `Go Pro`: x `478.5886`, y `968.1174`, w `316.9982`, h `36.2853`; `Step up to Elite`: x `870.5`, y `1080.625`, w `317`, h `36` |
| 375x800          | `369 / 369`                   | `Go Pro`: x `41.5722`, y `1598.0579`, w `285.9984`, h `36.2773`; `Step up to Elite`: x `41.5`, y `2339.1875`, w `286`, h `36` |

The page visibly included the seven primary navigation links and the neutral
Free/ILWIR+/Pro/Elite plan content. The local browser also logged
`TypeError: Failed to fetch dynamically imported module:
http://127.0.0.1:8080/@id/virtual:tanstack-start-client-entry` three times, so
this smoke run is not a clean interactive-runtime pass. It is local evidence
only and does not establish deployed behavior or a purchased Pro account.

## Live verification gate

To close the remaining proof gap, the owner must provide an authorized seeded
Pro QA account and approve a read-only browser run. For that account, capture
the returned tier and URL/route for every row above, then repeat after a
forced failed tier read. No live write is required for the read-only pass, and
no live credential was used by A4.
