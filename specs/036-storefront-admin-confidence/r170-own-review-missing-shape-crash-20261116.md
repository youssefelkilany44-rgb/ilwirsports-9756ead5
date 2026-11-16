# Spec036 R170 — prevent intermittent personal-review rendering crash

Source: exact production telemetry `client_error_occurrences` and `client_errors` after R168 release, 16 Nov 2026 at 06:23:33 UTC (14:23:33 MYT). One `router.defaultErrorComponent` occurrence on the public Sunday session article: `Cannot read properties of undefined (reading 'stars')`. Production stack minified; function attribution cannot be proven from stack alone.

## A — scope and competing hypotheses
- `OwnSessionReview` is a signed-in OPTIONAL panel mounted on public article and recap. Prior R167 code checked `q.data.kind === "unavailable"` but immediately read `q.data.review.stars` for any other non-none query result. If a stale/malformed legacy cached payload lacks a `review` object, it throws and blanks the parent route.
- Observed crash + code risk supports hardening. Stale-cache mechanism is a hypothesis, NOT established as factual root cause; do not attribute error to a named player/account.
- `SessionReviewsSection` public review list uses independently moderated, consented review pagination. No authenticated SQL read access added and no public review moderation/XP/Gallery logic changed.

## B — smallest source change
- [x] Validate optional `kind === "found"` + nonnull review object + finite stars + valid status BEFORE reading `review.stars`. Otherwise show a bounded retry tile, leaving article/recap visible.
- [x] Valid found review continues to render real stars and the existing QR-verified vs non-QR label; no silent review mutation.
- [x] Eight runtime React tests: malformed found without review, null, raw legacy shape, unavailable, NaN stars, valid five-star status, none-hidden. Update stale R167 source assertion to check stronger guard instead of string-matching old unavailable-only condition.
- [ ] Final adjacent regressions, lint, protected pre-push gate, PR merge and safe sequential Lovable deployment after R169 release.
- [ ] Live guest/admin/player 375/505 article/recap QA and post-deploy recurrence check in sanitized errors.
- [ ] Other current query-cache reports `Unread counts are unavailable` on chat-unread key remain a separate workstream: do not alter chat RLS while fixing this article crash.

## Release dependency
R169 CSV security PR #87 merged as 7db01fb9fbfc921bcc643484ef9e9c7ce88a7358 and imported by Lovable. Publish request 62724ff9-582d-4d53-b6d9-a5868169006f was accepted pending, but after 18 checks x-deployment-id still named R168 4102ea4f; NOT live-proven at time of R170 development. Do not falsely mark deployed.
