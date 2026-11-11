# Spec 036 — A70–A82: owner review-page, history, Arena sound annotations
Captured: 12 November 2026 (MYT) from 13 browser comments and screenshots. This ledger extends, never replaces, A01–A69. Screenshot annotations are product requirements, not database facts. A completion flag requires tests + GitHub SHA + Lovable sync + published browser QA. Recheck prior feature before editing.

| ID | Screenshot | Owner acceptance | Source baseline / dependency | Current status |
| --- | --- | --- | --- | --- |
| A70 | 1 | Ended-session review article uses past-tense **Who came**; dynamic joined/attended aggregate, optional participant avatars/names only if public profile and explicit permission. No exposure of private roster. | Public article is an authored body rendered via `SessionReviewPublicReader`; manual body must not be silently overwritten. Need privacy review for roster. | OPEN |
| A71 | 2 | Show host public display name and avatar rather than generic "session organizer". | `getRecapPublicData` currently returns only session title, date, venue. Preview slug lookup already returns hostName. Public avatar and privacy must be verified. | OPEN |
| A72 | 3 | Host sessions held: dynamic, accurate count, restrained accessible premium trophy treatment; avoid fabricated "41" for another host. | Count in rendered article is authored text. Host aggregate validation needed. | OPEN |
| A73 | 4 | Venue history count: correct distinct completed sessions at actual venue; premium style, no unsupported claim of zero. | Dynamic venue identity/dedupe needed; no hardcoded venue counters. | OPEN |
| A74 | 5 | Premium "What to bring / how to join" guidance matching each session's real host rules and actual payment flow, not a single hardcoded DuitNow QR. | Review article body is authored; preserve original; use trusted session fields. | OPEN |
| A75 | 6 | Clear after-session QR and review/attendance guidance, exact QR window confirmed from code, joined+review review XP10; attendance XP40/leaderboard only on legitimate, idempotent verified proof or approved moderation. | A63 is partial: +10 signed-in review, +40 QR attendance separately; `apply_review_attendance` hard-stops without proof. Explicit user's auto +40 even without scan remains proof-policy unresolved. | OPEN / safety-policy decision required |
| A76 | 7 | Reading links (recap, published article) appear after review form, once, with visually prioritized "review" action above them. | `SessionReviewPublicReader` nav and a second route nav currently appear **before** form. | IN PROGRESS |
| A77 | 8 | Remove duplicate review encouragement/info; show one clear down-arrow CTA. Do not expose internal indexing gate copy; improve sitemap/canonical/noindex logic, but never promise Google indexing. | A62 inline article/store cards already live; review page noindex is intentional, canonical article separate. | IN PROGRESS |
| A78 | 9 | All rating stars up to selected value glow, 3D depth, 44px+ hit areas, keyboard and reduced-motion support. | `SessionReviewForm` currently only fills exact selected star. | IN PROGRESS |
| A79 | 10 | Different signed-in joined, signed-in nonjoined, already reviewed, host, guest copy; no misleading blue tick or XP; signed-in identity from auth (never compare raw email), avoid guest submission. | A63 guest CTA and +10 signed-in migration previous. +40 attendance claim not yet live-proof. | OPEN |
| A80 | 11 | `/join/rsx-9pm-to-11-pm/review` should not 404. Keep old shared URL routing, resolve slug and redirect to unique session ID review; repeated weekly titles must not conflate session IDs. | The app has `/join/$slug` but **no `/join/$slug/review` route**. UUID route already works and isolates occurrence. Legacy slug can only identify a particular row if original mapping exists. | IN PROGRESS |
| A81 | 12 | In My Sessions > History, noncancelled completed joined player sees Review action and clear signed-in +10 XP (attendance separately verified); host sees Copy review link/share; each action targets immutable session ID so repeat titles do not collide. | `SessionRow` shows ended/cancelled badges and host's Use again, but no direct review CTA. | IN PROGRESS |
| A82 | 13 | Arena buzzer/male-announcer intelligibility in noisy environments, offline local sound, safe compressor/EQ/level controls, reduced-motion/accessibility, device-specific checks. | Arena WebAudio + speechSynthesis currently uses selected OS voices and volume setting; **cannot force a male local voice or override device OS max**; unsafe clipping/overdrive prohibited. | OPEN |

## Shared decisions
1. **Don't publish participants' names/photos from private roster data.** Only consented/public identities. Joined RSVPs are not proof that they physically came; attendance counts require checked-in or host-confirmed status.
2. Review must never grant QR attendance without valid attestation. +10 XP review and +40 attendance remain idempotent separate transactions. No duplicate XP or leaderboard fiction.
3. Google Search indexing is not guaranteed. Ensure the canonical authored article is indexable when eligible; review form intentionally `noindex,follow`. Use sitemaps + Search Console observations; never say "automatically indexed".
4. Audio cannot defeat OS volume limits or guarantee any particular male TTS voice; use compressor/EQ for intelligibility with safe gain, opt-in user gesture and fallback.
5. Avoid changing production payment/attendance migrations as part of presentation-only release. No customer notifications or test reviews on live sessions.

## Agile/SpecKit phases
- **A — Inventory/reconcile:** Read A01–A69 ledger + 13 owner screenshots, inspect live route and source. Assign A70–A82. Verify old code before duplicate changes.
- **B — Implementation/regression:** 404 legacy alias, history review/copy CTA, rating glow, reading-link placement; unit/SSR/a11y tests. Subsequent grouped releases for public privacy-safe host/attendance details and sound.
- **C — Protected release:** TypeScript with 8192MB heap; focused tests, review-diff, migration and dependency guard; fast-forward-only push; check preview-auth race map still intact.
- **D — Published acceptance:** Lovable source SHA exact match, deploy request completion as distinct state, custom domain HTML/SSR fingerprint and Playwright at 375/600px, guest/signed-in checks, URL 404 and same-title history, no JS exceptions, keyboard/a11y and offline if relevant.

## Known carryovers not closed
- P0 GitHub issue #38: prevent Lovable regeneration removing preview-auth race guard; repeated bot regression happened 11 Nov. Guard restored at `78e802594` but source-of-truth protection incomplete.
- A69 Arena names/goals implemented and live interacted; SSR saved voice off + offline worker fixes pushed to `b93b15013` and Lovable source synchronized, but 11 Nov public HTML still lacked `data-arena-hydration="post-mount-v2"`; pending deploy `cf34e948`; offline/disconnected production QA not yet accepted. See GitHub issue #39.
- A61/65 authenticated History latest-first pending; A66 recurrence visible list one RSX matching card passed, precise boundary and cancelled repeats outstanding; A67 WhatsApp strict canonicalization source tested; A68 GA4 connector linked but custom conversions pending.


## Phase B checkpoint ? 12 November 2026, 02:47 MYT
- A80 SOURCE PASS: `src/routes/join_.$slug.review.tsx` adds missing old link; public slug/alias resolves to a single session ID and redirects to the immutable `/sessions/$sessionId/review`. Exact repeated-title row cannot be guessed when its original slug mapping was lost.
- A81 SOURCE PASS: History row shows a player Review action or host Copy review link for noncancelled ended sessions, keyed by immutable ID; no false automatic 40 XP promise.
- A76/A77 SOURCE PASS: Removed the duplicate pre-form story navigation and the internal article indexing-gate message; the one reading-links nav is after the review form and keeps canonical article separate. Indexing remains GSC-UNVERIFIED.
- A78 SOURCE PASS: selected 5-star rating fills all stars through N with accessible single pressed control and reduced-motion hover guards.
- A75 SOURCE EVIDENCE: `QrAttendancePass.tsx` and `attendance.functions.ts` agree check-in window opens 30 minutes before kickoff and runs **until session end**; attendance +40 from review alone remains an unresolved proof/abuse decision.
- Regression: **44/44 focused tests PASS** across A70?A82, guest/member review forms, original UI, preview-auth race. **TypeScript --noEmit PASS** with 8192MB heap. New route regenerated via TanStack router-generator.
- Phase C/D are not complete until protected main push, Lovable source sync, publication, and real browser checks for the old URL, History role actions, star glow, review-link placement and hydration.
## Spec036 A83 MVP review + Arena sound hardening — 12 Nov 2026
- Reconciled all A70–A82 annotations; **only A83 is new** for MVP on the dedicated review page. A79/75 XP messaging and A82 audio are amendments, not duplicate IDs.
- Source: reuses existing MVP vote card on the dedicated post-session review before the review form; guest has no nominee roster. Existing MVP window 48h, vote XP5, winner XP25; do not silently change to requested XP100 without verified data-policy approval.
- Source: server rejects pre-open MVP voting, unverified voter/nominee, unrelated open requests, authenticated cron impersonation, nonhost resolution and ineligible chosen winner. Roster/tally/profile IDs redacted to unrelated signed-in viewers. Keep cron-only resolver path.
- Source: member review UX explains +10 review versus +40 accepted-attendance proof and host scanning the player's QR from 30 minutes before kickoff until session end. Dedicated review form omits duplicate prompt only when embedded.
- Source: reusable offline WebAudio presence EQ + compressor for synthesized buzzer/final-ten-second beep, best-effort locally installed masculine named voice, volume capped at 1. No OS speaker override or guaranteed gender; no remote TTS calls.
- Verification before release: 43/43 focused tests across six suites passed; diff review 0 findings. Full TypeScript/guard, release build, GitHub push, Lovable sync and mobile/offline acceptance still pending at this checkpoint.
- Acceptance ledger: specs/036-storefront-admin-confidence/owner-83-mvp-review-20261112.md. Open carryovers: winner public article/private identity consent, actual FCM/email notification transport, MVP XP100 policy, cron closure reliability, A69 offline browser and P0 preview-auth regeneration.
