# Spec036 R187 — GA4 booking and hosting conversions (17 Nov 2026 MYT)

## First-party baseline
- GA4 property 539010945 stream G-275K6EML37 has key events purchase, qualify_lead, close_convert_lead, not confirmed session booking or host creation.
- Windsor.ai GA4 last-month events included page_view, session_start, scroll, first_visit, user_engagement, click; no session_join_confirmed / host_session_created.
- Existing ILWIR internal analytics track join_success for both real joined seats AND waitlist; host wizard confirms persist UUID or recovers original UUID after lost response.

## R187 implementation
- New privacy-minimal src/lib/ga4-session-conversions.ts maps join_success with exact paid/free outcome (not waitlist) to session_join_confirmed; maps host_create_confirmed persisted/reconciled to host_session_created.
- Gtag payload only {flow:paid|free,source:confirmed_server_result}; no user, session, venue, GPS, phone, payment, QR, club or chat identifier. Existing Google consent defaults apply; missing/throwing gtag never breaks action.
- Existing track() invokes after worship-context privacy exclusions and internal short-window dedupe, preserving own RLS analytics persistence.
- Host wizard fires event only after confirmed session ID or authoritative recovery ID; never after optimistic creation, pending submit, error or unknown outcome.
- No money, roster, session, database schema or rule mutation. Google Analytics official guidance: https://support.google.com/analytics/answer/12229021 and https://support.google.com/analytics/answer/13128484

## Evidence and acceptance
- [x] R187 focused source, negative, privacy and emission tests 5/5 PASS.
- [ ] Protected 8GB TypeScript and pre-push guard, reviewed PR, Lovable exact source and public deploy fingerprint.
- [ ] Real paid/free user-joined and host-created authorized QA; compare GA4 events with server truth, no invented test conversions or synthetic customer bookings.
- [ ] In GA4 Admin, mark session_join_confirmed and host_session_created as key events only after verifying real event intake. Windsor GA4 connector has no write actions; this admin configuration is OPEN, not silently claimed complete.
- [ ] Verify Google Consent Mode and twice-click dedupe in browsers; verify Organic Search landing-page to joined-seat conversion attribution.