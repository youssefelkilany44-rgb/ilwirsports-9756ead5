# Contract: Recap, Automatic Stories, and Session Links

## Recap read

Extend the existing public `getRecapPublicData` read with the existing automatic article summary for the same public session. Do not create a new public article query in the component and do not weaken the existing public-session restriction.

The recap payload distinguishes, as far as the server read can establish:

- story loading/read failure;
- `pending` story;
- public `live_noindex` or `live_indexed` story with `article_url`;
- `private_draft` with no public URL;
- genuinely `none`.

A failed story lookup must not be relabelled as proof that no story exists.

## Recap presentation

Remove the admin-only “Turn into article” action and its busy/draft-toast path from recap.

| Story state | Recap behaviour |
|---|---|
| Public URL available | Render a reachable automatic session-story link |
| Pending | Explain the story is being prepared; no fake URL |
| Private draft | Explain no public story is available; never expose draft slug/address |
| None | Explain no automatic public story is available |
| Read failed | Offer truthful retry/fallback; do not claim absence |

Existing recap, review, awards, and index/noindex behaviour remains otherwise unchanged. `live_noindex` is not described as indexed.

## Canonical destinations

- Review with premium slug: `/session/{slug}/review`.
- Review without premium slug: `/sessions/{UUID}/review`.
- Recap: `/sessions/{UUID}/recap`.
- Automatic public story: existing `/blog/{article-slug}` emitted only by `getSessionArticleSummary`.

Product, MCP, WhatsApp/share, and metadata consumers must be audited before editing; shared helpers are preferred over copied string construction.

## Session/worship polish boundary

Reuse the existing Matchday, venue/mosque external direction handoff, Qibla, prayer, WhatsApp, MOVE, player-profile, and recap/story modules. Only demonstrated defects receive changes. Missing prayer/mosque/location data yields a retry or truthful unavailable state, never a guessed place/time.

## Acceptance controls

- Fixtures for public indexed, public noindex, pending, private draft, absent, and failed story lookup.
- Slug and UUID review fixtures compared across UI/MCP/share/metadata.
- No rendered or returned private draft URL.
- Populated/empty/failed/restricted/success recap states at 375px with reduced motion.
- Existing external maps open through the canonical handoff; no OpenStreetMap directions endpoint is reintroduced.
