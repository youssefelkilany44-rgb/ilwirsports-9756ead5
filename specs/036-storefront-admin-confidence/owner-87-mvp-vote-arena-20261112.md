# Spec036 owner annotations A86–A87 — 12 Nov 2026 MYT

## A86 — MVP voting is not a QR check-in

Owner screenshot: RSX post-session review says "Get scanned in next time to vote and earn XP." This text and the scanned-attendee-only voting rule conflict with the owner's correction.

### Acceptance
- Any authenticated ILWIR member may cast exactly one public-session MVP vote during the original 48-hour voting window, regardless of attendance scan; one ballot per session/user, no self-vote, no forged nominee or scope, no votes before session end, after expiry, in cancelled sessions, or for unrelated private sessions.
- Ballot nominee choices are actual joined/attended session participants. Do not expose private player profiles to unrelated accounts; guests may browse the public story and review (after Turnstile), but ballots require an authenticated unique user identity.
- Review form for a signed-in *joined* but unscanned player provides an optional played/missed-scan attendance claim. Claim remains pending verification in the existing `session_attendance_claims` table. It does not set attended status, fabricate QR records or pay +40 attendance XP. Nonjoined/waitlisted feedback is permitted but cannot claim physical presence via this checkbox.
- Host/staff review must independently verify corroborating evidence before any official physical-attendance status/XP. Explicit owner request to treat a review as verified attendance conflicts with factual attendance rules and needs an authoritative, auditable verification decision before marking +40 XP completed.
- Retain +10 signed-in review XP, guest email hashing, CAPTCHA, private session denial, 14-day review window, staff moderation, duplicate constraints, and saved author text.

### Implementation slice
- Server `session-wrapup.functions.ts`: independent joined-player nominee roll, unique insert with existing COALESCE index, private view policy, accepted-proof MVP XP separate.
- UI `SessionWrapupCard.tsx` and session review route: no "Get scanned" veto, QR-free vote messaging, original 48h closure.
- Review handler and form: explicit joined-player claim flag and pending claim record, no automatic proof/XP. Guest submission respects Turnstile, public/ended visibility, SQL IP/email rate limits.
- Required final QA: browser signed-in nonparticipant voting/duplicate attempt/private nominee privacy; claim created once and visible only to claimant/host/staff; guest real Turnstile + email-claim, no user payment/XP mutations in QA.

## A87 — full-time audio and noisy-environment clarity

Owner screenshot: /arena Buzzer siren/horn/whistle/chime/stadium controls.
- At 0:00, automatic full time plays exactly THREE clear, separated LONG blasts in the selected buzzer style; muted mode remains silent, countdown seconds 1–10 unchanged, Test button remains a short preview.
- Shared offline WebAudio schedules 1.2s blast + 0.35s separation x3, paired midrange frequencies, bounded output EQ/compressor without clipping, best-effort local speech and voice delayed until alarms finish.
- No web app can exceed hardware loudspeaker SPL or promise hearing in every stadium/noisy environment. Check on actual device and external speaker at safe levels.
- Tests require exact oscillator schedule, one full-time trigger per game, mobile/offline browser no JS errors, settings persistence, and measured audibility on a real device.

## Article Brain continuation (no duplicate annotation)
- Production DB read-only snapshot: 57 published (56 session stories flagged nonindexable, one product article flagged indexable), 6 drafts, zero current drafts tagged autopilot blocked. Cron enabled; success does not prove indexing. No bypass of quality gates or manual lock to force low-value articles live.
- Agent already plans, restores/generates heroes, repairs own drafts, publishes when sourced/readiness gates pass, and reports blocked reasons. Repeat current DB and Search Console QA after actual deployment.

## Release law and progress
- User requested professional SpecKit implementation; prior owner ledger A01–A85 remains intact. New IDs A86/A87 only. Do not mark fully accepted until protected GitHub push, exact Lovable import, successful deployment and real browser acceptance.
