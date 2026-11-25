# R10 durable free-product journey source evidence

## DID

Implemented a real default-off journey worker after base commit `1d166c830cae9cb1561923342253b48a0cb5a942`, in separate files. The prior engagement and push approval artifacts are unchanged.

- The immutable enrollment binds Agent02's actual account reward grant to its exact free claim, account-owned zero-value free order and one active digital entitlement. It uses the entitlement creation instant, not a click, download event or download count. One grant and one account/family are unique.
- The policy fixes one channel and at most three stage days in 0–20. The horizon is the earlier of the authoritative reward expiry and 504 hours from access. Stage offsets use exact hours, so a database session's DST cannot change the window. Missed old stages are skipped.
- The bounded selector examines up to 100 eligible unenrolled grants, then returns at most three distinct-account contacts. Paid/invalid sources are filtered before that bound to prevent starvation. The worker processes those contacts serially.
- Email reuses `processMarketingCampaignRecipient`, existing unsubscribe/footer/privacy checks, the existing managed transport, `marketing_email_deliveries` and the shared `promo_delivery_reservations` ledger. One atomic provider-start RPC takes the canonical per-user advisory lock, rechecks all authorities, reserves one existing email slot and records start.
- Push creates one immutable linked, single-account draft. The worker verifies and confirms it through the existing signed push approval service under the exact enabled standing policy. It never sends FCM directly. Root's real sender remains the only push delivery and cap authority.
- Both channels recheck current policy and approver, the exact access/claim/order binding, the current Agent02 reward quote, paid conversion, consent, minimal mode, MYT 22:00–08:00 and custom quiet hours, cancellation and the original horizon. Email checks the shared cap at start; root performs the canonical push cap check before the journey guard.
- Consent withdrawal, minimal mode and entitlement revocation leave a permanent stop receipt even if the value is restored between ticks. These private source triggers insert only into the new stop table. That table intentionally has no foreign key that could introduce a source-to-journey lock inversion. The final fence rereads the receipt after taking source locks.
- Unknown provider outcomes stop the journey for review. Expired started email leases do not resend. Push reconciliation reads root's actual `push_delivery_attempts` states; an approval/queue entry is never reported as acceptance or device delivery. Real settlement remains recordable after policy, role or cancellation changes.
- New authenticated admin server functions save an exact policy **disabled**, read the actual enrollment/contact receipts and cancel a journey. They require literal `has_role === true` and repeat authority checks in SQL. A server response with unknown policy fields is rejected rather than exported as an untyped receipt.

Commerce stop reasons distinguish `reward_redeemed` and `first_purchase_ineligible`; they do not assert a verified live-revenue conversion.

The account reward code remains in the private authoritative receipt. Promotional email contains the verified percentage and a written-month MYT expiry; this avoids falsely treating a numeric code/date as a phone number under the existing privacy guard.

## Exact integration contract

| Surface | Contract |
|---|---|
| Candidate migration | `specs/omnicommerce-agent04-growth/free-product-journey.sql`; Agent05 reserves/applies the version after dependencies and review. |
| Existing scheduler hook | Root adds `drainFreeProductJourneys(3)` from `src/lib/free-product-journey-worker.server.ts` to the existing authenticated `broadcast-dispatch` cron handler. No new cron is created. |
| Producer flag | Exact `ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED === "1"`; default is disabled. Email also requires its existing flag, API credential and signing secret; push also requires the existing receipts-v2 flag and signing secret. |
| Standing policy | `omni_configure_free_journey(actor, source, expected_revision, policy)` always saves disabled. Owner review/Agent05 activation must bind the exact returned source/revision/channel/stage copy. Disabling the database policy is the authoritative pause for already queued push work. |
| Enrollment/recovery | `omni_enroll_free_journey(grant_uuid)` is idempotent. `omni_free_journey_due_contacts(limit, email_ready, push_ready)` performs bounded recovery from committed grants. No issuance/download enrollment trigger is required. |
| Email | `omni_claim_free_journey_contact(id)`; `omni_begin_free_journey_email(id, token, user, verified_email, runtime_enabled)`; `omni_settle_free_journey_email(id, token, user, outcome, provider_id)`. |
| Push linkage | Nullable `push_campaigns.journey_stage_id uuid`, unique when present and immutable. It binds to `omni_free_journey_contacts.id`; the stage has exactly one matching `push_campaign_id`. |
| Root push hook | `omni_free_journey_push_guard(campaign_id uuid, user_id uuid, p_start boolean DEFAULT false) RETURNS boolean`. Missing/false guard on a linked row must fail closed. Nonjourney rows acquire no journey dependency. |
| Snapshot fence | `p_start=false` does not reserve contacts or take journey/contact update locks. |
| Final push fence | Root holds campaign → delivery attempt → canonical per-user promo/prefs locks, then calls `p_start=true`; guard locks journey → contact and records one stage start. The same approved campaign can address multiple current owned registrations, while root keeps per-device starts single-use. |
| Push approval recovery | `omni_validate_free_journey_push_draft` rechecks the standing authorization before confirmation. `omni_finish_free_journey_push_approval` records the confirmed queue receipt. Recovery reuses that same campaign; it does not create a replacement after an uncertain response. |
| Stop trigger footprint | AFTER preference/consent changes on `profiles_private`/`marketing_email_consent`; AFTER status changes/delete on `product_entitlements`. Only the new own stop table is written. Agent05/Agent02 must review the entitlement-trigger footprint before application. |

Dependencies are Agent02's free reward and welcome money-integrity authorities, existing entitlement/consent/promo tables, the existing marketing policy migration, root's receipts v2 and the corrected push approval candidate. The native fixture uses root's actual new optional-link guard and cap-retiming implementation, including `initial_reserved_at`.

## EVIDENCE

Final focused Windows process **33852**, exit **0**: **42/42** (29 durable journey worker/tick cases, 8 existing email worker cases, 5 immutable window cases), single worker and no parallel files. Scoped ESLint including its Prettier rule and explicit Prettier check passed on all four new TypeScript files. No full TypeScript/build/PGlite process was run by this child.

Actual isolated PostgreSQL **17.6** integrated fixture, exit **0**, 2026-11-25 00:57:05–00:57:07 UTC:

- `scripts/test-omnicommerce-free-journey-native-pg.sh`
- `scripts/fixtures/omnicommerce-free-journey-native-schema.sql`
- `scripts/fixtures/omnicommerce-free-journey-native-cases.sql`
- `scripts/fixtures/omnicommerce-free-reward-quote-authority.sql`
- Durable receipt: `r10-free-journey-native-receipt.json`.

The fixture executes the actual journey SQL, root approval and delivery functions, and the exact Agent02 read-only reward quote body plus welcome-blocking predicate. It does not execute a reward issuer, payment finalizer or external provider. It covers strict ACL/default-off, exact access/grant identity, repeat-download dedupe, three contacts, 504-hour/DST horizon, true MYT 21:59→22:00 start denial, permanent reconsent/reactivation stops, paid conversion, reward revision drift, cancellation, unknown no resend, actual linked push approval/start/acceptance/unknown, two devices/one stage/one reservation, both directions of the shared cap, and a leading 101-paid-source cohort without starvation.

Two independent database sessions visibly contended at the shared email start lock: one started, the other returned false, with one reservation and one email row. A second test held the source entitlement lock while the provider transaction held the journey and waited; revoke→restore then committed without deadlock, and the provider returned false before any reservation. The permanent stop was reread after the wait.

| Final native input | SHA-256 |
|---|---|
| Journey SQL | `282b9e597eb6fc2f46b5da33d9bf3c54b3ab759cbd87be32aff7d3225260a3ee` |
| Native runner script | `a917fe6abdd6b4a44effd56bf8bd98679758299b246377192bcaeebf1e530c10` |
| Native cases | `b77386521ac411001da6ce9a4c7ebe2b5baebab262bf5f02b1ac8351fa741505` |
| Root receipts SQL dependency | `3151d45802f4a02b42c8acdde49585951164ca0132753c41994d413e77ac8559` |
| Root corrected approval dependency | `3e5936a94adee9c3fb15284a18d3c4720ee5d355b384fbf5cc038313c2003554` |

Other fixture and binary/log hashes are in the receipt. Windows candidate SQL/script hashes were checked against these exact native inputs.

## FAILED / BLOCKED / NOT DONE

Initial native iterations exposed syntax/fixture failures; they were corrected before the passing final run. The final owned focused/native checks have no outstanding failure.

Physical-product follow-up is **unsupported** until Agent02 supplies a trustworthy successful fulfilment receipt. Current `delivered` status or an admin audit is not treated as one. The initial owner copy contract explicitly supports English; other locale policy input is rejected.

This source has not been applied, activated, deployed or pushed. Root still owns scheduler integration, pinned combined review and the coordinated full repository guard. Agent05 owns production migration/version/activation. Policy rows remain disabled when configured, and all existing 778 acceptance ledgers remain unchanged. No financial authority, shared registry, email template registry/router, article/wishlist source or frozen approval file was edited.

## NEXT

Root cherry-picks this separate journey commit after the existing engagement/approval commits, verifies the pinned combined source, wires only the existing scheduler hook and retains the linked-row fail-closed root guards. Agent05 reviews the new source-trigger footprint and prerequisites before any candidate application or owner-approved activation.

## Skills used

| Skill | Application |
|---|---|
| WorkBuddy hub | Agent ownership, evidence-first collaboration and scoped delivery. |
| WorkBuddy Ad Tracking Technical Expert | Consent, truthful queue/provider/device distinctions and no fabricated conversion or reward issuance. |

Self-assessment: substantive durable digital implementation and meaningful native/worker evidence complete; full release acceptance remains with root/Agent05.
