# Spec036 R216 — premium plural session links and protected auth continuity

## Repro against R215 production, 19 November 2026

Public /session/run-it-back-5s-ok: HTTP 200.
Public /join/run-it-back-5s-ok: HTTP 200.
Internal /sessions/246080c3-be24-47e6-81e2-5f83a8ca6875: HTTP 200.
Owner-intended /sessions/run-it-back-5s-ok: **HTTP 404**.
Public /session/rsx-9pm-to-11-pm-amvh/review: HTTP 200 with recap.
Legacy /join/rsx-9pm-to-11-pm-amvh/review: HTTP 307 to exact UUID review.
Plural /sessions/rsx-9pm-to-11-pm-amvh/review: HTTP 200 but did not resolve its slug through the UUID-only loader.
Login?redirect= and /auth/callback?next= routes returned HTTP 200 with noindex.

## R216 implementation and invariants

- Non-UUID, strictly bounded safe session slugs redirect from /sessions/<slug> to existing public premium /session/<slug>. Unknown slugs are resolved by that public landing with existing 404/retry handling.
- Canonical session UUIDs stay on /sessions/<uuid> and continue through the authenticated server authority, onboarding gender/phone checks, real payment/receipt moderation, access/roster checks and join gates.
- Carry approved invitation query across the premium alias, public landing, login deep-link storage and authenticated UUID navigation. Do not expose tokens in logs.
- /sessions/<slug>/review redirects to /session/<slug>/review, which resolves exactly one session UUID before loading the public recap; all existing /sessions/<uuid>/review and /join/<slug>/review behaviors remain.
- No join, payment, RSVP, review, XP, account or customer data is changed by the redirect or its tests.
- Restore the exact A-B-A per-key revision guard removed by Lovable AI bot commit 506b893. Do not claim a generic bot SEO fix is safe if it modifies previewAuthStorage.ts.
- Refresh the old test expecting onSavedJoin to invoke doJoin directly; the current guarded resumeJoinAfterProfile preserves lineup selection and handles paid versus free safely.

## Release/acceptance

- Unit tests for safe slug and UUID classification, malicious-slug refusal, invite and review redirects, CTA continuity and preserved preview-auth guard.
- Existing join, profile, authentication, paid/free source and review tests.
- Full Windows pre-push guard with TypeScript, security, immutable code closure, migration scan, lockfile and diff review. No local Vite production build by owner rule.
- After exact GitHub merge + Lovable import, deploy ONCE and verify exact x-deployment-id on homepage, premium plural redirects, existing singular join/session, UUID detail and review with read-only HTTP probes.
- A public HTTP 200 or source unit test does not prove authenticated paid/free joins. Real-account E2E must be isolated and must never create payment/XP/review rows in genuine player accounts without authorization.
