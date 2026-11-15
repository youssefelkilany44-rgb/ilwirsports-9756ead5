# Spec036 R162 — Owner recap/article annotations A161–A166 and five security flags (16 Nov 2026 MYT)

Owner supplied screenshots and six browser comments:
- A161: UUID recap /sessions/ac41c1ef-5a9a-4524-9087-c55d52cefe61/recap says no verified reviews despite a submission. Source truth: one **pending**, consented, non-QR-verified member review; nothing may be displayed publicly until approved.
- A162: recap award breakdown reports zero as though all XP were zero. Source truth: no official session_mvp_awards, but session-linked xp_events 16 join (+320), one host (+80), six ballot (+30), one review submit (+10) = **24 events / +440 XP**. These are separate from attendance verification; one claim row alone does not prove accepted QR proof.
- A163: recap hard-coded host manual MVP selection for 24h, while same session's ballot closes 2026-11-17 08:00 UTC and six votes exist; source of truth is system automatic 48h settlement.
- A164: require unique readable premium title in recap link; DB has unique lower(slug) index and actual long slug. Keep legacy UUID via redirect.
- A165: show same existing MVP ballot/timer/tally on signed-in recap while keeping guests from private roster and voting; reuse SessionWrapupCard rather than rewrite votes.
- A166: published associated blog article reviews/star ratings/media. Public review list is visible+consented only. Source gallery holds one publicly available album/photo but no review_id-to-photo relation; show as unattributed **session gallery** rather than make fake reviewer media.
All six must remain independently checked in Phase D. Approval of the pending review is not automatic. No customer votes, awards, XP, moderation, media or attendance entries changed.

## R162 small coordinated source patch
- [x] A/B: Public recap loader supports UUID and verified unique stored slug, UUID links redirect to slug, canonical, sitemap and IndexNow share slug with UUID fallback.
- [x] A/B: Recap/article display visible+consented guest/member/QR-verified review cards with individual stars; verified-only aggregate and JSON-LD remain verified-only. Pending, hidden or nonconsenting content is excluded.
- [x] A/B: Look up gallery_albums/gallery_items instead of missing gallery_photos relation; public, nonhidden, undeleted album photo only, HTTPS link and no uploader identity. Article and recap share same gallery component. A photo cannot be attributed to a reviewer without actual association.
- [x] A/B: Show actual official awards separately from aggregated earned XP ledger, no invented attendance; distinguish join/host/vote/review/winner XP.
- [x] A/B: Reuse authenticated SessionWrapupCard for in-window candidates and live tally; guests only see sign-in notice, no private roster names.
- [x] Initial core 22 recap/SEO unit tests pass; latest source changes need full retest and protected gate.
- [ ] C: TypeScript + security guard PASS against final source, protected PR, merge, Lovable import/deployment.
- [ ] D: Authenticated user and guest Chrome 320/375/505/768 for UUID redirect, slug SSR, official MVP timer, xp+440, review pending copy (no leak), article photo, no JS/5xx/overflow, mobile nav and 27/27 smoke.
- [ ] External pending: staff moderation decision (not forced), actual guest/verified approved rows and media attachment-per-review schema, MVP final award cron after deadline.

## Lovable security scanner screenshot: 5 current warnings — preliminary triage, NOT blanket ignored
- Warning 1 test email arbitrary address: current sendMarketingTestEmail takes NO recipient input; admin role rechecked and it derives signed-in admin's own email, honors opt-in. Do NOT assume all other admin email routes are safe without audit.
- Warning 2 test push arbitrary device: sendDeepLinkTestPush takes arbitrary client token with admin role but no fcm_tokens ownership binding. **Actionable**; bind to current admin user token and add regression tests, separate guarded security patch.
- Warning 3 test AI call arbitrary number: placeAdminTestCall accepts client phone (normalized), caps 5/24h and checks admin, but does not ensure it matches the admin's own verified profile phone. **Actionable**, separate guarded patch, do not place real calls during QA.
- Warning 4 revoked private session after redemption: live has_session_invite(uuid,uuid) checks revoked_at IS NULL and expiration. A signed-in joined participant may also retain independent membership rights; full RLS/read check and revoke semantics must be audited before altering rights.
- Warning 5 CSV/spreadsheet injection in venues.functions.ts: inspected module has no CSV export; shared csvSafeCell is used by invite export and escapes leading formula prefixes but OWASP notes save/reopen and Unicode variants can bypass. Check all export paths and spreadsheet fixtures before making broad changes.
Avoid clicking Lovable Fix all: any agent change must be reviewed in GitHub source, guarded and tested. Source: OWASP WSTG CSV Injection and Lovable Nov 2026 security guidance.

## No authorizations inferred
No real MVP vote, moderation approval, artificial XP/attendance, review media attribution, unconsented communication, provider calls, or data migration in R162. Preserve A159/A160 and G4 previously verified releases.

## Extended owner analytics remain independent
- Sign-ups attributable to the review link, newly joined members, referred conversion, and attendance verification by recipient require opt-in/referral attribution plus onboarding and privacy audits; do not count all sessions, referrals or XP as acquisitions.
- Distinguish submitted/pending/approved review cohorts, verified attendance proof, and official MVP honours from ballot engagement in every aggregate. Do not publish reviewer identity without their own profile publicity and review consent.
- The direct per-review photo upload feature is not represented by a review_media relation. If required, implement a moderated source-media relation with contributor consent and rights later; do not claim session gallery belongs to a reviewer.
