# R10 engagement actions and journey boundary

Status: source implemented; not deployed or activated.

## Changes

- The engagement admin guard accepts only boolean true from has_role. Missing identity, malformed truthy values and authority errors fail closed before privileged access.
- Email shortcuts now preview the exact selected account through the existing compliant marketing campaign authority. Explicit approval reuses the signed audience/content token. The UI distinguishes preview, queue receipt, unavailable authority and uncertain confirmation; no notification-table write is called an email or push send.
- Reward shortcuts read Agent02's committed commerce_free_reward_quote_v1 contract (04cd3c0f4c4976f203c5166b4c8ea5fce6d3c0cf). They never issue an ad hoc VIP code, change ILWIR10, invent eligibility or write discount_codes. Missing or invalid authority is shown as unavailable. Account-bound issuance remains private to the existing commerce free-claim transaction.
- Push handoff supplies an exact validated recipientId to Campaign Center; malformed UUID input is rejected instead of becoming the all-subscribers default. The recipient remains pinned through preview/reset/save, and a different audience draft cannot be loaded into that context.
- Email queue receipts are schema checked, including the approved recipient count, before the UI can claim a committed queue outcome.
- The existing journey decision boundary now requires verified product access and enforces an immutable 21-day window even when reward validity is longer. Unknown, duplicate or future contact history cannot authorize a preview. Default policy remains off.

## Verification

Single-worker Vitest with frozen existing dependencies, no build or PGlite:
55/55 tests passed in five suites, exit 0.

- 038-engagement-actions.test.ts: 25
- 038-engagement-action-review.test.tsx: 5
- 038-journey-window.test.ts: 5
- omnicommerce-email-campaign.test.ts: 8
- omnicommerce-r5-growth-policy.test.ts: 12

The previous contact-cap fixture asserted three contacts including a future day7 while the clock was on day3. Its clock now uses day10, preserving the intended cap test while testing malformed future history separately.

## Remaining dependencies and limits

- Agent02 reward SQL and existing email campaign candidate must be integrated/applied under Agent05 ownership before those runtime services are available. No grant issuance or real provider call was tested.
- Signed push approval and frozen recipient authority are a separate R10 follow-up; the exact recipient handoff does not itself authorize delivery.
- The journey policy is a preview boundary, not a durable automation worker. Still needed: atomic account/grant/family/stage reservation in the shared promotional ledger, immutable grant-to-journey anchor, fresh access/reward/consent/stop-state validation at provider start, event intake without restart on repeated downloads, bounded hosted recovery, owner policy preview/confirmation, and cross-channel delivery receipts. No automated journey acceptance is claimed.
- Shared staff guard truthiness is owned by Agent01 and is not changed here.
- Full integration types, full protected guard, migration application, provider receipts and browser/device acceptance remain separate gates. No production sends, flags, payments or migrations were performed.

## Skills

| Skill | Applied use |
| --- | --- |
| WorkBuddy | Selected the relevant marketing measurement specialist |
| WorkBuddy Ad Tracking Technical Expert | Separated authoritative issuance, consent, queue approval, provider acceptance and delivery claims |

Self-review: concrete safety defects corrected and focused behavioral tests passed; release and durable journey completion remain open.
