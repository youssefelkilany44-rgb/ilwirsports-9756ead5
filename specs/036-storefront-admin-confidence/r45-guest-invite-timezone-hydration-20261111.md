# Spec036 R45 — Guest invite MYT hydration mismatch, 11 November 2026 MYT

## Observed production evidence
- Production deployed SHA at discovery: `6968c5d75c0a57bdd1cfde2ca3b8243d38003088`, Lovable deployment `6232090a-7cda-4167-a31d-11474b9dfb89`.
- Read-only Chrome smoke at desktop 1280px on `/join/rsx-9pm-to-11pm` returned HTTP 200, no overflow, but one browser pageerror `Minified React error #418` (text hydration mismatch). Guest at 375px returned 200 without error in the first sweep. The underlying preview component used `new Date(...).toLocaleString(undefined,...)`, which depends on the server's and device's default locale and timezone.
- New pure `formatPublicSessionWhenMYT` uses a fixed Malaysian UTC+08:00 interpretation, UTC getters and fixed short labels, with an explicit `MYT` suffix. It never guesses an invalid or missing start time. Both `/join/$slug` and `/session/$slug` reuse `PublicSessionPreview`, so the same deterministic preview path applies to each.
- Focused preview + lineup test suite: 30/30 passed, including 3 new timezone invariants (UTC vs Kuala Lumpur vs Los Angeles), midnight/noon rollovers, and missing/invalid input. Full 8GB TypeScript and production live browser recheck are separate gates.

## Independent Arena offline evidence
- An **immediate** Chrome offline reload after just 1.2s failed while the app's service worker had not completed warming; do not call that an offline-ready test.
- With 14.5s initial online warm, a dedicated read-only 375px Chrome probe found the dedicated service worker activated and controlling /arena; cache `ilwir-arena-public-v2` contained anonymous HTML plus 23 static assets. Offline reload returned HTTP 200, visible scoreboard and game history, zero page errors.
- This supports offline-after-cache, not a guarantee that cold first-visit offline or OS speech will work. Real speaker/mute/countdown and mobile device acceptance remain open.

## Phased acceptance
- [x] A — Reproduce desktop guest hydration mismatch; identify default-timezone-dependent JSX date formatting.
- [x] B — Deterministic, explicitly labeled MYT formatting with invalid-data fallback; no booking/auth/attendance/payment changes.
- [x] C1 — Focused tests 30/30; zero source-diff reviewer findings.
- [ ] C2 — Complete full TS, review staged diff, merge to GitHub main, Lovable exact-SHA import, production build and deploy.
- [ ] D — Repeat 375/1280px guest invite and `/session/$slug` with UTC/overseas simulated TZs, confirm zero React 418 and correct time; keep actual authenticated join flow and date/fee truth separate.

Derived issue; **not a 61st owner screenshot**. Keep 60-owner acceptance ledger unchanged.
