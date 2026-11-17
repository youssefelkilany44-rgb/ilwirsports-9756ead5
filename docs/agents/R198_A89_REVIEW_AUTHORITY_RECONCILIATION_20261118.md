# Spec036 R198 — A89/A95 Review-attendance policy reconciliation (2026-11-18 MYT)

## Latest owner policy controls
The Nov 10 R38/issue #24 called review-based attendance XP unsafe, and a Nov 11 hard-stop migration encoded that historical position. **Owner A89 (Nov 12) explicitly superseded it**: an eligible joined non-host player reviewing an ended, noncancelled session may establish *community review-attested attendance* and earn +40 review_attendance XP, independent of QR scanning. A95 (Nov 13) confirmed the bench/joined RSX example with +40 review-attendance XP and separate +10 review-submission XP, with no QR scan. Neither is a simulated QR claim.

The later Nov 12 migration 20261112205000_spec036_joined_review_attendance.sql reinstated this policy and was applied. The Nov 9 20261109110000_spec036_review_feedback_safety.sql remains unapplied and the Nov 11 20261111143000_spec036_review_attendance_hard_stop.sql is now superseded; **never replay either as a live hard-stop without a fresh owner instruction**. Existing migrations stay immutable.

## Read-only live database evidence (18 Nov)
Three current reviews: two joined non-host member reviews, one visible and one pending, both without QR timestamp and each with 40 review_attendance XP plus 10 review_submitted XP. The guest pending review has neither reward. There are two review-sourced attendance claims and zero physical QR stamps for these review records. This is consistent with A89/A95, not independent physical attendance proof. There was no XP, claim or review production write in R198.

Production functions: apply_review_attendance(uuid) still implements +40 review-sourced XP; separate xp_on_session_review_created awards +10 for eligible reviews. Review triggers call the appropriate functions. The A89 disposable PostgreSQL/PGlite suite confirms positive eligibility, host/waitlist denial, duplicate idempotence and hidden/restored-review reversals.

## Newly fixed source copy inconsistency
The six scheduled review reminders had a mix of opposite claims: a host follow-up promised +40, while host/player heads-up, sharing, prompt and final reminder denied all review-based attendance. The MCP host-request-reviews response repeated the outdated rule. The email template preview and the seven localized review-nudge dictionaries (English, Malay, Arabic, Indonesian, Turkish, Urdu, French) were outdated too. R198 now consistently distinguishes eligible +40 review-attested community attendance, +10 review-submission reward and independent QR proof. Language drafts require native-speaker verification; copy uses only verified eligibility qualifiers.

New 036-r198-review-policy-consistency.test.ts guards the owner-supersession and final SQL migration order and checks six reminder kinds, seven locales and MCP message. A second review found the live member status/roster copy in src/lib/i18n/domains/sessions-review.ts (four outdated keys across seven locales) and session-review-player email preview, also fixed. Native-language validation still required. Expanded UI/email and A89 PGlite suites passed 115/115 focused tests.

## Acceptance gates
Source tested only until protected guard, PR merge, exact Lovable source import, public deployment ID and meaningful live reminder check. Still open: authorized host/player/waitlisted guest browser QA, moderation reversal and reward-ledger companions in independent QA, Golden/leaderboard parity, native-language review and provider delivery. Never fabricate production XP or approve attendance as QR-verified from review alone.

R197 previous release independently confirmed live on both domains as deployment 75e61ed0-4141-4b23-b658-4bf10f1051d2, main SHA 2251a5167e118f5a00632bb7eac5fbc656447be9. Authenticated security acceptance still separate.
