# Spec 036 — R54 / existing A91 Home MVP count blank despite real award

Verified 13 November 2026 MYT; do not create a duplicate owner annotation.

## Phase A — production ground truth
- Real Chrome on ilwirsports.app at 375px and 1280px showed Home MVP proof tile as an em dash instead of a count. Production database contains one session_mvp_awards row.
- PostgreSQL grants: anon SELECT on session_mvp_awards = false; authenticated SELECT = true with RLS; service_role SELECT = true.
- getHomeFeed previously called countMvpPlayers with the anonymous/publishable-key Supabase client. The countMvpPlayers function needs a private read to union/distinct real session MVP awards and tournament MVPs, so anon returned a permission failure. The UI correctly rendered unknown instead of inventing zero.

## Phase B — scoped fix
- getHomeFeed now uses its already-existing server-only supabaseAdmin client for cachedGlobalStat('mvps_total', ...) while keeping public Home output strictly to the aggregate number of unique winners.
- No API exposes award row IDs, private player profiles or service credentials. Missing/errors still show unknown rather than zero.
- Focused regressions: 35/35 green across new A91 security/source test, existing Home MVP count/1,000+ page cases, waterfall and A90 parity.
- No migrations or live MVP/XP/ballot changes.

## Additional A90 live evidence
- Home attendance-verified = 2 at both 375px/1280px; /play Verified sessions = 2 and Open sessions = 7 at both viewports.
- Chrome pageerror=0, horizontal overflow=false; the private count_validated_public_sessions(text) RPC exists with service_execute=true and anon_execute=false.
- A90 moderation-reversal and negative-role cases remain open.

## Phase C/D
- [x] A: verified broken Home tile, production award, and RLS root cause.
- [x] B: scoped aggregate client fix and 35 passing tests.
- [ ] C: TypeScript, protected guard, non-force main push, Lovable exact source/build publication.
- [ ] D: hydrated Home shows 1 MVP at 375px/1280px, public leaderboard consistency, no console/overflow or identity leak; no real award mutations.

Source: src/lib/home.functions.ts; tests: src/test/036-a91-home-mvp-private-award-count.test.ts plus existing Home/A90 suites.