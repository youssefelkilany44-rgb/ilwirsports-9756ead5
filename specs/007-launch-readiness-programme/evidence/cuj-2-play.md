# CUJ-2 Play — find a session, RSVP, reload-persist (T074), measured @ 6ba3ff3db

## Verdict: BLOCKED on fixture data — recorded as far as it exists today

**Exact stop point:** the member-signed-in `/sessions` surface renders
correctly (sport filters, My/Nearby/Trending tabs, map discovery) but
states **"No sessions in your area yet"** for the KL area. There is no
joinable session to RSVP to. Probes: `scripts/probe-sessions.mjs`,
`scripts/probe-sessions2.mjs` (member session, 375px, scrolled, tabs read).

## What WAS proven

- **Control PASSES:** signed-out visitor's RSVP/join attempt is refused /
  gated (`cuj-2-play.spec.ts` CONTROL, 1 passed).
- Sessions surface renders for the member with zero fatal console patterns;
  no blank screen, no crash — the empty state is honest ("Be the first to
  host"), not a dead end.
- No RSVP was fabricated: hosting a throwaway session to RSVP to it would
  pollute production with a fake event, and the QA member lacks organizer
  capability. Manufacturing the fixture to unblock the journey would be the
  exact fabrication this lane exists to refuse.

## To unblock (owner)

Publish or seed one open session near KL (or grant the QA member a
standing test session), then re-run `e2e/cuj-2-play.spec.ts` — the main
test auto-skips only when no join affordance exists, and otherwise performs
RSVP → reload-persist → withdraw with zero trace.
