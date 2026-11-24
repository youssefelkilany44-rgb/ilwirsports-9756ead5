# R10 analytics identity and truthful metrics evidence

## Scope and source

Branch: `feat/omnicommerce-04-analytics-r10`.
Base: `f8946eace3f0bbb878344bcf8122e9a448b978ed`.
Owner: Agent04 analytics child. This is source and local verification evidence, not a claim of deployment or production acceptance.

Read the repository `AGENTS.md`, relevant Agent04 handoff/lane instructions, and the authoritative Spec038 documents in the Agent05 worktree. This change addresses the concrete identity defect and adjacent analytics truth gaps within the delegated section 6 / Domain 17–18 contract. No shared root handoff, instruction file, requirements ledger, FCM, article, payment producer, or shared application layout was changed.

## Implemented behavior

### Emission-time identity, consent and timing

`analytics.ts` now captures the existing auth-boot authority synchronously, before subscriber callbacks or async work. Each pending row retains its actor ID, actor revision, local session, path, emission timestamp, and advertising-consent snapshot. Flush never asks the current account to supply a new identity for old events.

- A to B, A to B to A, sign-out, sign-in after anonymous emission, and unconfirmed boot invalidate unsafe pending rows. Rows are dropped with aggregate diagnostics; they are never relabelled or silently retried under another actor.
- A local analytics session rotates with actor tenure. It is held in memory for the page lifetime; an unbound session-storage identifier is no longer reused across accounts.
- The database `created_at` field now records client emission time, with `props.__analytics.timestamp_basis = client_emitted`. This is an observational timestamp, not a server clock or payment-settlement timestamp. Historical rows are not rewritten.
- Public browser events/debug buffers expose only `auth`, `sessionId`, `path`, and `advertisingConsent`. Actor ID and revision remain in the private persistence context and do not become public event fields.
- The existing consent key is `ilwir.ads_consent`. Missing, malformed, or inaccessible values do not grant permission. The session GA4 bridge requires both an emission-time grant and a still-current grant. A later grant cannot authorize an old event; a subscriber revocation prevents emission.
- First-party operational event storage remains distinct from advertising permission. This patch does not amend the separate existing T-014-071 commerce conversion policy or introduce another consent/auth authority.
- The existing worship routes and prayer/deen/barakah event exclusions still run before callbacks, buffers, persistence, or session conversion bridges.

`analytics-payload.ts` takes an immutable, bounded JSON-safe copy before consumers see the event. It omits concrete credential, contact, raw-message, private-message, and stack fields; redacts email/Bearer/JWT-like values; strips route/source query strings and fragments; and bounds depth, key count, array length, string size, and total payload. This is a defensive filter, not permission to place arbitrary personal free text in analytics.

Persistence remains fire-and-forget, with one insert in flight, a 200-row pending cap, existing flush cadence/sampling, and the existing failure pause. An ambiguous failed insert is dropped rather than retried. `getAnalyticsPersistenceHealth()` returns aggregate counts only: acknowledged rows, stale/unconfirmed/overflow drops, failed batches, pending count, and in-flight state. Existing database RLS remains the final boundary if SDK authentication changes during an in-flight request; this change does not weaken policies or bypass them.

### Original transaction mode and event receipts

`recordStoreEvent()` now reads the matching persisted order before storing a decisive money-path observation.

| Original order mode | Event classification |
| --- | --- |
| `live` | `live` |
| `sandbox` | `preview` |
| `free` | skipped as a paid-money observation |
| missing or unsupported | unavailable; no invented live classification |

The order owner is authoritative. Caller `mode` remains a compatibility hint only; caller `user_id` no longer overrides the persisted owner. A later runtime config switch cannot reclassify the order. Amounts must be safe nonnegative integer cents, successful/refund amounts must be positive, and currency must be a three-letter code. Unknown amounts/currency are refused rather than converted to zero/default currency.

The existing unique `(event, event_id)` receipt remains authoritative for deduplication, using the order ID as a stable fallback when no event ID is supplied. `ignoreDuplicates` preserves the first row, mode, and deployment version. The helper now checks PostgREST write errors and returns a truthful receipt:

| Status | Meaning |
| --- | --- |
| `accepted_or_duplicate` | Write was acknowledged or the unique observation already exists; it does not prove a new conversion |
| `skipped_free_order` | The authoritative order is free |
| `unavailable` | Authority, input, or write evidence is missing; `reason` identifies the bounded cause |

Analytics remains best effort and does not prove payment capture, settlement, or provider delivery. Payment/refund rows remain money authority. Existing producers were inspected and the contract was sent to root for Agent02 coordination. No payment producer, provider request, refund path, or historical financial row was changed.

### Complete user metrics and unavailable UI

`getAdminUsersGeo()` now accepts only strict boolean `true` from the existing admin/super-admin authority set. Malformed truthy role results do not grant access.

Profiles, sports, preferences, presence, account classifications, declared country, and the profile-integrity report are read in stable exact-count pages. Smaller PostgREST row ceilings are followed until the exact population is complete. Failed, changing, duplicate, invalid, missing-count, or excessive source reads are refused rather than shown as successful zero/truncated data. The explicit per-source ceiling is 50,000 rows and is an unavailable condition, not a truncation policy.

Total users and top-sport preferences now use the same selected cohort. Orphan profiles are always excluded. Internal/test accounts are included only when explicitly requested for operations, and the existing showcase/privacy minimums remain in force. Signup months use the Malaysia calendar boundary; responses label `reportingTimezone = Asia/Kuala_Lumpur` and `sourceCompleteness = complete`.

`UsersAnalytics` displays an unavailable alert and accessible retry when the report fails or has no totals, including failed refetches with cached data. A successfully measured empty population still displays zero. The component no longer fills unknown counts with fabricated zeros or casts totals to `any`.

## Verification

Existing frozen dependencies were reused through a junction to the Agent04 node_modules. No dependency installation or lockfile change occurred. Tests used the existing happy-dom unit project and one worker.

Latest focused command:

```powershell
node node_modules/vitest/vitest.mjs run --project unit --maxWorkers 1 --minWorkers 1 src/test/omnicommerce-analytics-identity.test.ts src/test/omnicommerce-analytics-money-mode.test.ts src/test/omnicommerce-users-geo-truth.test.ts src/test/account-classification.test.ts
```

Result: **4 files / 63 tests passed**, 5.48 seconds, run at 07:45:36 local tool time.

| Suite | Tests | Evidence |
| --- | ---: | --- |
| `omnicommerce-analytics-identity` | 16 | Account-switch provenance, A-B-A revision, anonymous/unconfirmed states, event time/path, private context, immutable props, bounded single-flight buffer, failure pause, consent, worship, payload filtering |
| `omnicommerce-analytics-money-mode` | 16 | Persisted original mode under config changes, stable first receipt, free/unknown refusal, order owner, invalid amount/currency refusal, explicit write failure |
| `omnicommerce-users-geo-truth` | 18 | Small-page completion, identical cohorts, orphan/test privacy, MYT month boundary, all seven source failures, row ceiling, strict roles, real empty zero |
| `account-classification` | 13 | Existing real/internal/test/orphan metric contract remains passing |

Earlier adjacent six-suite run: **75 of 76 tests passed**. Identity (16), money mode (16), database backpressure (26), worship client exclusion (8), and GA4 session bridge (5) all passed; four of five worship-origin cases also passed. The sole failed case was PGlite initialization with `RangeError: Array buffer allocation failed` at its `initdb.ts:87`, before the migration assertion. Root was informed, and no PGlite rerun or heavier task was attempted after the resource restriction. This is not claimed as a passed SQL/RLS acceptance test.

The three adjacent existing suites received only auth-boot mock setup required by the synchronous authority import; their assertions were not weakened. An initial new fixture used a noncanonical `/prayer` route and was corrected to the actual `/ar/deen/prayer` route before the passing identity run. No production privacy rule was changed to accommodate a test.

No full TypeScript check, production build, deployment, authenticated production trace, or provider-console verification was run. These remain root-coordinated gates. Local log files are excluded from the commit; source tests and this evidence are the durable record.

## Integration and remaining acceptance

- Root coordinates independent review of the final commit, full compiler/guard gates under the shared resource lease, and integration into Agent04. The local static review result is reported with the exact commit SHA in the handoff.
- Agent03 frontend authority is preserved. Existing `track(name, props)` callers need no new parameter. The new optional consumer concern is the additive public `AnalyticsEvent.context`; do not surface private actor identifiers. The new health API is aggregate-only and does not create a user-facing health dashboard by itself.
- The parent campaign child owns `admin-user-engagement.functions.ts` and `UsersEngagementAnalytics.tsx`; this change neither edits nor claims its campaign-action transport result.
- The complete route/journey inventory, exact route smoke evidence, server-to-provider purchase reconciliation, complete money-mode legacy policy, Store Brain health UI, and verified live dashboard/provider parity remain wider acceptance work. This patch does not claim every route is instrumented or every revenue row reconciled.
- No migration is required by these source edits. Old analytics timestamps and historical unknown transaction modes are not backfilled or fabricated.
- Independent runtime checks must verify account changes against deployed RLS and observable consent behavior. An event may be lost during an auth transition by design; avoiding cross-account attribution takes precedence over retaining that unsafe observation.
- No external writes, provider sends, production customer edits, secrets, or private message bodies were used as evidence.

## Skill use

| Skill | Applied |
| --- | --- |
| `wb-workbuddy` | Isolated branch ownership, source-versus-live evidence, bounded local gates, truthful blocker handoff |
| `wb-expert-ad-tracking-technical-expert` | Conversion authority, consent snapshots, immutable transaction mode, dedup receipts, and no fabricated measurement |

Primary reference checks: [Supabase auth state notifications](https://supabase.com/docs/reference/javascript/auth-onauthstatechange) and [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security). These support preserving the existing auth/RLS boundary; repository behavior and the local tests are the evidence for this implementation.
