# CUJ-1 Arrive and belong (T073), measured @ 6ba3ff3db — PASS 3/3

`e2e/cuj-1-arrive.spec.ts` (3 passed, chromium):

- Anon landing @ 375px: renders (1,801 chars), zero personalisation markers.
- Anon landing @ desktop: renders (1,846 chars), zero personalisation markers.
- CONTROL: revoked/forged session → 1,846 chars, **not personalised**. The
  forged token does not reach account content; the app serves the public
  landing.

No defects found on this journey at this SHA.
