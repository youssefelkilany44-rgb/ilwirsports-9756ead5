# Spec036 R218: make premium sign-in navigation pre-hydration safe

## Actual browser evidence (19 November 2026)

Headless installed Windows Chrome at 390 x 844 rendered:
- /join/run-it-back-5s-ok: real premium title, MYT kickoff, venue Unifi Arena, RM18 and sign-in CTA; clicking SIGN IN TO JOIN reached /login?redirect=/join/run-it-back-5s-ok
- /session/run-it-back-5s-ok: same public card, but rapid click on SIGN IN TO OPEN remained on the same URL in the initial browser check. No page JS exception.
- /sessions/run-it-back-5s-ok?invite=example12345678: 307 to public premium landing, invite intact; clicking sign-in reached login with /session/run-it-back-5s-ok?invite=example12345678 intact.
- /session/rsx-9pm-to-11-pm-amvh/review and its /sessions/<slug>/review alias both rendered public matchday journal and correct sign-in return route for the exact UUID review.

The shared PublicSessionPreview CTA was a JavaScript-only button with onClick navigate; on a slow/mobile SSR hydration boundary, a tap can occur before the listener exists. A user needs a real hyperlink even when JS is slow/disabled.

## Minimal fix

Replace the existing button with TanStack Link to=/login and search.redirect=existing redirectPath. Link SSR emits a normal href; browser can navigate without JS. Preserve the existing CTA wording/visual class and use text-center for anchor layout. No changes to auth, QR, gender/phone, joining, monetary, payments, private sessions, review authority, or user data.

## Acceptance

- Unit source contracts for real login anchor, invitation return path, labels, no direct join or payment.
- Existing premium, invite and auth callback regressions and preview auth race guard.
- Full protected 8GB TypeScript/guard/migration/lockfile/diff review, exact GitHub merge SHA and Lovable source import.
- Deploy once, verify x-deployment-id plus previous R216 and R217 acceptance. In an installed Chrome mobile viewport, click both join and singular premium sign-in and verify login redirect. Verify SSR link with JavaScript disabled.
- This does not substitute for authenticated paid/free payment E2E.
