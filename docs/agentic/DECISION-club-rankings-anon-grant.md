# Decision: no anon grant on club_rankings or club_honours

**Date:** 2026-12-15. **Status:** decided, do not reverse without a consumer.

The club page's Rankings and Honours sections returned 42501 for every viewer
until migration `20261215130000` granted SELECT to `authenticated`. Anonymous
reads are still denied on both tables, deliberately.

Why:

- Nothing anonymous reads them. The in-app club route (`/clubs/$clubId`) is
  auth-gated in `beforeLoad`, so a signed-out visitor is redirected to sign-in
  before any query runs.
- The public SEO club page (`/club/$slug`) reads through `getPublicClub`, which
  does not touch either table.
- A grant with no consumer is only a wider read surface. If a public page ever
  needs rankings, grant `anon` at that moment, with the page that needs it in
  the same change.

If you are here because a public page shows an empty or failing rankings block:
check whether that page is reading `club_rankings` directly, and if it is, that
is the decision to revisit - not this file.
