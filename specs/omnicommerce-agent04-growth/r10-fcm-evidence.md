# R10-FCM implementation and validation evidence

Agent04 owns this source package. Agent05 alone owns production migration versions,
activation, main promotion and publication. This document binds the source and
fixture results; it does not assert production or device acceptance.

## Implemented behavior

- A stable canonical audience snapshot includes complete device and distinct-person
  counts. Readers page by registration identity and refuse more than 20,000 devices
  explicitly. Approval freezes approved users and payload; dispatch rechecks the
  current selector, registration owner/version, approval authority and preferences.
- Each device has a durable claim, provider-start marker and settlement. A claimed
  attempt can recover before provider submission. A provider-started timeout is
  uncertain and cannot automatically resend. Cancellation stops unstarted work and
  retains started work for reconciliation and late signed receipts.
- Provider acceptance, device receipt, explicit display and click/open evidence
  remain distinct. A history-row creation or inbox read is not push evidence.
  Legacy rows are explicitly ambiguous, with unknown receipt rates rather than 0%.
- Domain-separated HMAC capabilities bind the attempt, campaign, recipient,
  notification, registration and registration version. Atomic PostgreSQL receipt
  writes make replay idempotent across devices and recipients. Receipt lifetime
  starts at the actual provider-start timestamp, not the age of a queued snapshot.
- Fresh promotional admission uses the existing per-person advisory lock and shared
  email/push reservation history. It checks current consent, minimal mode and quiet
  hours, reads the clock after lock acquisition, and enforces the rolling cap. The
  existing reservation is retimed to the provider start; its original timestamp is
  preserved in `initial_reserved_at`. No second reservation is created.
- A linked reward journey requires its authoritative optional journey guard before
  audience preparation and immediately before provider start. An ordinary campaign
  does not require the journey migration. A linked campaign fails closed if its
  authority is missing. A denied final journey check may conservatively retain a
  retimed cap reservation; that does not authorize an additional contact.
- Invalid-registration deletion is a compare-and-swap over the complete original
  identity and version, and is authorized only by structured FCM `UNREGISTERED`.
  A failed compare-and-swap preserves the new registration and topic membership.
  Provider topic fan-out is disabled in favor of owned local membership expansion.
- Web background messages are data-only. The actual service worker records display
  only after `showNotification` succeeds, avoids a second Firebase SDK display,
  and records route resolution only after navigation returns a usable client.
  Native callbacks send signed observations to the hosted receipt endpoint.
- Self-test diagnostics read the current administrator's actual test campaigns,
  attempts and signed receipts. Old manual diagnostic logs remain unverified.
  UI, CSV and MCP metrics share complete SQL aggregates and explicit evidence units.
- The cron reconciles expired started deliveries before testing provider credentials.
  Failure to read recovery state blocks new v2 provider submissions. The approval
  trigger rechecks current authority when entering a sendable status; subsequent
  settlement and device observations remain recordable after actor revocation.

## Validation

The focused command uses the existing frozen dependency environment and one worker:

```sh
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 \
  src/test/022-c5-campaign-quiet-hours-dispatch.test.ts \
  src/test/omnicommerce-push-diagnostic-evidence.test.ts \
  src/test/028-s040-promo-retry-suppression.test.ts \
  src/test/022-c5-campaign-test-send.test.ts \
  src/test/omnicommerce-push-v2-worker.test.ts \
  src/test/omnicommerce-push-v2-receipts.test.ts \
  src/test/omnicommerce-push-service-worker.test.ts
```

77 tests / 7 suites passed again after final formatting, strict-type corrections
and typed history-evidence parsing at 08:47:36 MYT, 25 November 2026. The process
exited 0 (6.94 seconds reported by Vitest); `git diff --check` also passed.
Scoped ESLint on all touched source/test TypeScript files exited 0 after correction;
five pre-existing console-error warnings in FCM/notify transport remain. No lint
rule, test assertion, dependency or release guard was disabled.

Three actual PostgreSQL 17.6 fixture runs exited 0. Receipts and logs are under
`evidence/r10-fcm/`. They used an owned disposable localhost cluster, synthetic
identities and no provider requests. The source hashes match the synchronized
Windows candidate. The existing off-PC PostgreSQL runtime was reused; no shared
Windows heavy validation lease was taken for these small database runs.

| Fixture | Completed UTC | Scope |
| --- | --- | --- |
| `test-omnicommerce-push-native-pg.sh` | 2026-11-25 00:38:33 | Atomic receipts, RLS/ACL denial, replay, rollback, version CAS, stable pages, cancellation, expiry, complete counts and fresh shared caps |
| `test-omnicommerce-push-integrated-native-pg.sh` | 2026-11-25 00:37:14 | Actual approval + canonical audience + delivery chain, revocation after start, selected registration, frozen users, cancelled unknown settlement, late receipt and terminal recovery |
| `test-omnicommerce-push-approval-native-pg.sh` | 2026-11-25 00:38:46 | Approval authority, nonce replay, drift, schedule binding, immutable payload, terminal resurrection denial and explicit self-tests |

The core fixture held the first transaction open and observed the second session
waiting on its lock with `pg_blocking_pids` before releasing it. It did this for
two devices of one person, distinct recipients, and two campaigns competing for
one person's remaining shared cap. Parallel process launch alone was not accepted
as contention evidence. The combined fixture loads the actual approval function
after removing the core fixture's explicitly labelled approval stub. The standalone
approval fixture still uses its labelled selector stub; it is not audience proof.

Native execution exposed and corrected an untyped `NULL` timestamp in recipient
preparation. A fixture role-name mismatch and PostgreSQL boolean assertion mismatch
were corrected in the test harness. None of the failed preliminary runs is a pass.
The schema fixture contains relevant legacy columns/grants, not a production clone.
Agent05 must compare actual target definitions, RLS, versions and locks before apply.

## Candidate checksums and order

| Candidate | SHA-256 |
| --- | --- |
| `push-delivery-receipts.sql` | `3151d45802f4a02b42c8acdde49585951164ca0132753c41994d413e77ac8559` |
| `push-campaign-approval.sql` | `3e5936a94adee9c3fb15284a18d3c4720ee5d355b384fbf5cc038313c2003554` |
| `support-fcm-uncertainty.sql` | `d8f92f539186cfdd4c03566112ff10094d651aa1e1c945ee4150473f8cbe3905` |

Apply only as a reviewed, coordinated forward migration. The receipt/audience
candidate precedes approval. The optional journey candidate follows both and the
authoritative reward/access migrations. Support uncertainty is separately based on
the existing support delivery table. Existing promotional cap tables/functions are
prerequisites. No historical migration has been edited or marked applied.

`ILWIR_PUSH_RECEIPTS_V2_ENABLED` remains unset/off until Agent05 approves activation.
The new database approval policy defaults off. Live campaigns need the canonical
explicit approval flow; own-device tests are separately constrained. Production
preflight must identify existing queued/sending campaigns and synchronize the
permission/topic-client changes with code rollout. Do not silently adopt or retry
legacy ambiguous deliveries. Pausing new sends must not erase their receipts.

## Remaining release and acceptance evidence

Final independent source review must name the exact commit/range after the last
correction. Static diff review is a separate gate. The full TypeScript/protected
guard needs its coordinated exclusive Windows slot and the current main ancestry;
no local production build is permitted. Agent05 must record exact remote SHA,
compatible migration receipts, off-machine build, Lovable import/deployment and
served source identity. None is inferred from these fixture results.

Live acceptance still needs approved QA identities and real devices: own web/native
registration, account change/rotation, explicit self-test, one display, foreground
receipt, click/deep link, permission denial, cancellation, unknown-provider hold,
quiet/cap suppression, metrics/export parity and absence of unrelated sends. Force
stop, disabled permissions and offline devices are not promised guaranteed delivery.
No customer campaign, production SQL, paid provider action or live device success
has been performed or claimed by this package.
