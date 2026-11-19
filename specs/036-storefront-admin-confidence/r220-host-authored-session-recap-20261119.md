# Spec036 R220 — real host-authored public recap editing

## User impact

All 60 published session stories are readable but correctly noindexed for
insufficient original verified match evidence, cancellation or unsupported AI
copy. R219 fixes the source projections; it cannot create missing first-person
reports. Before this change the sessions table had a recap_text column, but
the src app had no host UI/write action for it. Database inspection found zero
notes on these 60 sessions.

## Scope

- In the UUID session's existing host tools, once the real end_at has passed,
  show a small editorial form for public, noncancelled sessions. Do not create
  an unauthenticated public write endpoint or expose the form to players.
- The host explicitly certifies this is their firsthand, truthful account
  and consents to showing it in the public session recap. No public display
  of private phone numbers, emails or raw HTML is permitted. Minimum
  25 words (short notes are allowed but not automatically indexable), maximum
  3,600 characters, and full client/server validation.
- Server createServerFn is protected with requireSupabaseAuth, service-role
  read, exact session host_id, visibility, noncancelled status and a passed
  end_at. Concurrency-safe compare-and-swap conditions are checked in the
  UPDATE as well as initial read. A concurrent second tab cannot overwrite
  another note silently.
- A real host can retract a previously published note, also with explicit
  consent, server host proof and atomic compare-and-swap. Automatic article
  body/manual content, session booking, payments, XP, attendee rows and
  moderator review records are NEVER changed by this endpoint.
- Existing public session review automatically reads sessions.recap_text,
  and R219's auto session-story worker reads only its word count. These
  existing readers are reused; no copy-paste publication or alternate source.
- Save session_change_log metadata with old/new word counts (not raw prose);
  if audit persistence fails the UI acknowledges this separately. The
  actual session note update remains the only content write.
- A 150+ word original firsthand host note, positive public gallery evidence,
  verified attendance and the existing 60+ SEO readiness threshold are
  still required by the site; this form does not loosen those rules or
  guarantee indexability, AI citations, Google indexing or reviews.

## Regression evidence / release requirements

- Unit/scoped DB mock tests: true host vs outsider/anonymous, cancelled,
  private, not ended, failed writes, simultaneous stale tab, public consent,
  personal contact and HTML rejection, note removal and audit-data privacy.
- Existing R216/218 premium join/slug/review/login and R219 session-story
  noindex/verified evidence tests remain intact; protected TypeScript,
  migration, lockfile, auth guard, code review gate must pass.
- Merge exact head/0 behind, Lovable import SHA exact, one production deploy.
  Verify x-deployment-id, public guest, login callback and five current
  editorial guides/sitemap. Authenticated host UI and save should be tested
  on an isolated authorized QA session; never edit a real host's account
  or publish an invented match story during QA.
- Manual owner articles and all previously published stories remain
  unchanged unless their authenticated host explicitly submits or retracts
  a recap. Existing overdue sessions stay marked as recorded; do not rewrite
  status merely because end_at is past.

## Known limitation

A saved host note immediately appears in public recap, but an already
published deterministic story's body/metadata refresh still depends on
the bounded scheduled agent and its failure/ownership rules. The system
must report article readiness and real indexing separately.
