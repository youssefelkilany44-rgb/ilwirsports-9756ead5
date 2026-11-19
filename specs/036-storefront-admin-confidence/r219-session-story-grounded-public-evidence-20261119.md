# Spec036 R219 — session-story grounded public evidence

## Owner's goal and direct production evidence (19 Nov 2026, MYT)

The user wants public, readable premium session reviews and useful, search-worthy
session articles without invented match facts or dead-end join/login journeys.

A read-only inspection of the production CMS showed 87 published articles,
including 60 public-readable session stories intentionally noindexed:
45 readiness_below_60, 10 cancelled_session, 5 ungrounded_ai_copy.
Of those 60 stories, 51 session end times had elapsed; only one session row
was marked completed. No corresponding session had a saved recap_text note.
The 60 had two photos in public albums (in two sessions), three verified
attendance participant rows, and only one visible public-consented review
across the available DB sample. These facts do not justify bulk indexing.

The session-story generator already has a proper noindex/duplicate/quality
gate, and the independent public recap/gallery uses verified photos,
QR-verified reviews and sessions.recap_text. But the generator projection
omitted the real recap_text column, passed a never-populated session.recap
object and had no public-gallery photo read. It also counted any public
consented review as index evidence without verifying attendance/reviewer kind.

## Scope of R219

- Add only the existing sessions.recap_text to the generator's server-side
  session projection, and convert it into an aggregate host note word count.
  Do not send the raw authored note or identifiable people to the AI.
- Read public gallery albums only if is_public=true, visibility=public, and
  not deleted, hidden or archived. Count non-video items only after validating
  their storage paths with the same safeGalleryPath predicate as the public
  recap. Check exact counts and fail closed (null) on database errors,
  incomplete pages or invalid identifiers. Do not pass gallery URLs/captions
  or uploader names to the AI.
- Count only visible AND consented AND verified-attendance reviews of kind
  verified; exclude deleted, guest, unverified and private reviews from
  SEO eligibility aggregates. Public review UI retains its own privacy policy.
- Keep previous null values for an empty host note and zero public photos so
  rollout does not change facts_hash for every existing story and trigger
  an unnecessary gateway regeneration. Substantive evidence additions may
  refresh automatic stories through the existing bounded worker.
- Keep the current manual-owner lock, private/cancelled/QA blockers,
  noindex readiness threshold, dedup, bounded AI retry, and article format.
  No database migrations, no payment/session-user mutations, no new paid
  AI QA probes and no forced Google indexing.

## Acceptance gates

1. Unit tests prove public-only album filters, valid gallery storage paths,
   exact pagination, zero versus unknown, no private media/identities, and
   QR-verified reviewer eligibility; all previous session article and recap
   IndexNow regression tests remain green.
2. The protected 8 GB prepush guard must pass TypeScript, security, lockfile,
   committed source closure, migration scan and diff review before any merge.
3. Merge exact branch SHA through GitHub, wait for Lovable to import the exact
   main SHA, deploy once, verify the response x-deployment-id, 5/5 existing
   owner-requested articles, sitemap parity and premium/join/review/login
   routes on the custom domain. Article generator output is verified by later
   real worker receipts, not guessed from the cron's HTTP invocation.
4. Never promote the 45 low-readiness stories just by lowering gates or
   inventing narratives. Actual host notes, verified attendance, consented
   reviews and valid photos must exist; no current evidence implies automatic
   promotion. Future host-authored recap collection and complete authenticated
   paid/free joins remain separately gated tasks.

## Existing sources

- src/lib/session-article/automation.server.ts
- src/lib/session-article/facts.ts
- src/lib/session-article/gates.ts
- src/lib/session-review/public-gallery.server.ts
- src/routes/sitemap-recaps[.]xml.ts
- Supabase production read-only articles, sessions, session_reviews,
  session_participants and public gallery rows.
