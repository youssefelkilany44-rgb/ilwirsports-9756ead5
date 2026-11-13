# R68 — AdSense review-only publisher loader (2026-11-14 MYT)

## Owner source and account evidence (Phase A)
Owner explicitly asked to re-enable the Google AdSense ad loader and push/deploy.
Connected Gmail account `youssefelkilany55` message dated 2026-10-25 titled
"Action needed: Your AdSense application" identifies publisher
`pub-8601180242474373`. Google says changes are needed before site approval,
but that generic email does **not** identify the exact issue. Google AdSense Sites
and Policy Center remain the authoritative account-state/review controls.
Google help:
- https://support.google.com/adsense/answer/12176698
- https://support.google.com/adsense/answer/12170222
- https://support.google.com/adsense/answer/9274516

## Root cause and implementation (Phase B)
- `adsReviewMode` existed but RootShell's consent-first bootstrap and the SPA
  loader still checked only `ADS_ENABLED`. So review mode did not actually
  bootstrap AdSense, while enabling paid ads prematurely would also display
  unapproved units.
- Explicit production-default `adsReviewMode` now runs through tested pure
  flag resolution; env overrides `ADS_REVIEW_MODE=false` and
  `VITE_ADS_REVIEW_MODE=false` can disable. Local dev/tests remain off.
- RootShell appends the known `ca-pub-8601180242474373` script after
  Consent Mode v2 defaults only on allowed public/discovery/editorial routes.
  Client route transitions also inject/remove appropriately.
- Strict sensitive-path denylist includes sessions (join/detail), worship,
  settings, admin, checkout, store, orders, account, registration, profiles.
  Ad units remain impossible while `adsReviewMode` is on; `ADS_ENABLED`
  remains false, so no real ads, and no approval is implied.
- The AdSense review dashboard now defaults to relevant public trust/article
  routes and detects the consent-first dynamic bootstrap when inspecting SSR
  markup (rather than requiring a literal async `<script src>`).
- Prior owner-authored articles, payment info, XP, and database unchanged.

## Validation and release (Phase C)
- Focused AdSense+GSC+Article Agent Vitest: 54/54 PASS.
- Independent production Vite build not attempted locally (repo workstation
  rule), source typecheck/protected guard to run after commit.
- Production deployment, exact Lovable SHA import and public browser/network
  validation must be individually evidenced, not assumed from feature push.

## Live acceptance (Phase D)
- On public homepage/blog: AdSense publisher bootstrap present, correct ID,
  consent defaults execute first; no ad unit or blank placeholder.
- On session detail/join, payment, store, deen, settings and admin:
  no AdSense SDK request.
- `ads.txt` correct and public; Google AdSense Sites issue/policy detail
  must be inspected by the account owner before clicking Request review.
- No guaranteed approval, displayed ads, Google indexing or earnings.
- Rollback: explicit matching production server/client review-mode flags false
  (or revert this source commit) while leaving paid ad flags OFF.

## Remaining dependency
After production inspection, owner can request review in AdSense Sites only
after resolving the specific "Needs attention" problem and required account
setup. Never click repeated resubmit blindly or claim "Ready" from local scores.
