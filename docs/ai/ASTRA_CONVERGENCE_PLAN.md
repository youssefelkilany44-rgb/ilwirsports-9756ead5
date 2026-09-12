# Wave 2 → Release Convergence Plan v1

**The next milestone is an integrated, schema-compatible candidate with complete sandbox lifecycle evidence. Production release remains gated.**

This is a read-only execution plan. No files, commits, database records, or deployments were changed.

## 1. Verified baseline and changes to the brief

| Item | Current evidence |
|---|---|
| Local branch | `codex/wave0-convergence-0912` |
| Local HEAD | `3c767d1238ec1f1955fe61a577b18e4d63c9ea2b` |
| Repository remote | `youssefelkilany44-rgb/ilwirsports-9756ead5` |
| Existing worktree modification | `.delegate/config.json`; preserve it |
| Agent 2 remote SHA | **UNVERIFIED**. `git ls-remote` failed because GitHub was unreachable |
| Wave 0/1 test results | Reported in the brief and repository records; not rerun during this planning turn |
| Production DB counts and migration state | Supplied snapshot; not independently refreshed |
| Spec task recount | **486 checked, 292 unchecked, 778 total** across Specs 001–011 |
| Release documentation | Contains conflicting historical SHA fields; requires reconciliation |

The brain records Wave 1 completion and Agent 2’s UI work, but those records do not establish current remote or deployed state. [Brain handoff](C:/Users/joo/Downloads/ILWIR_ALL_IN_ONE/00_Brain/HANDOFF.md:7)

Source inspection adds four explicit gates:

| Finding | Consequence |
|---|---|
| `approveManualPayment` and `updatePaymentStatus` update the payment before writing `orders.paid_at`; those order writes do not inspect the returned error | The `getStoreToday` read fallback does **not** establish write compatibility with the old schema. Prove recovery from payment/order divergence |
| `requireAdmin` accepts `super_admin`, while the pending metadata RPC explicitly checks `admin` | Prove a **super-admin-only** identity through the real RPC and current `has_role` implementation |
| `executeRefundOrder` accepts partial amounts, blocks subsequent refunds after a settled refund, and delegates `status: "refunded", restock: true` | Partial refunds, cumulative amounts, subsequent refunds, and inventory policy need reconciliation before certification |
| `getAdsConsent()` returns `granted` for missing storage values and storage failures | Audit the complete CMP/SSR/client sequence before declaring consent readiness |

These are source observations; their deployed effects remain **UNVERIFIED**. [Payment writes](D:/app/ilwirsports2/_codex_work/wave0-convergence-0912/src/lib/admin.functions.ts:453), [metadata RPC](D:/app/ilwirsports2/_codex_work/wave0-convergence-0912/supabase/migrations/20260912090000_admin_public_schema_metadata.sql:1), [refund boundary](D:/app/ilwirsports2/_codex_work/wave0-convergence-0912/src/lib/refund/refund-order.ts:77), [consent reader](D:/app/ilwirsports2/_codex_work/wave0-convergence-0912/src/components/ads/AdSenseLoader.tsx:80).

## 2. Dependency DAG

Each packet has exactly one primary tier. Its prerequisites still apply: an `EXTERNAL_PROOF` packet cannot start its runtime phase before the listed schema and integration gates.

**`READY_NOW` means immediately assignable in a subsequent execution lane. It does not authorize writes during this read-only session.** Each implementation packet must first establish the applicable Spec Kit prerequisites.

### Convergence dependencies

```mermaid
flowchart TD
    A0["A0 READY_NOW<br/>Integration preparation"] --> A1["A1 BLOCKED_BY_AGENT2<br/>Verify remote SHA and integrate"]
    D0["D0 READY_NOW<br/>Migration package and compatibility"] --> D1["D1 BLOCKED_BY_MIGRATION<br/>Isolated staging schema parity"]

    C0["C0 READY_NOW<br/>Commerce contracts and harness"] --> C1["C1 EXTERNAL_PROOF<br/>Serial HitPay sandbox rail"]
    A1 --> C1
    D1 --> C1

    R0["R0 READY_NOW<br/>Refund reconciliation"] --> R1["R1 EXTERNAL_PROOF<br/>Refund lifecycle"]
    C1 --> R1

    M0["M0 READY_NOW<br/>Membership contracts"] --> M1["M1 EXTERNAL_PROOF<br/>Activation and member purchase"]
    C1 --> M1

    F0["F0 READY_NOW<br/>Flex preparation"] --> F1["F1 EXTERNAL_PROOF<br/>Flex lifecycle"]
    T0["T0 READY_NOW<br/>Team preparation"] --> T1["T1 EXTERNAL_PROOF<br/>Team lifecycle"]
    U0["U0 READY_NOW<br/>Tournament preparation"] --> U1["U1 EXTERNAL_PROOF<br/>Tournament lifecycle"]
    C1 --> F1 & T1 & U1

    E0["E0 READY_NOW<br/>Email event audit"] --> E1["E1 EXTERNAL_PROOF<br/>Delivery evidence"]
    R1 & M1 & F1 & T1 & U1 --> E1

    N0["N0 READY_NOW<br/>FCM lifecycle audit"] --> N1["N1 EXTERNAL_PROOF<br/>Device delivery"]
    A1 & D1 --> N1

    W0["W0 READY_NOW<br/>Existing SEO and consent audit"] --> W1["W1 EXTERNAL_PROOF<br/>Google account and crawler evidence"]

    P0["P0 READY_NOW<br/>Resource baseline and query audit"] --> P1["P1 BLOCKED_BY_MIGRATION<br/>Staging workload verification"]
    A1 & D1 --> P1

    S0["S0 READY_NOW<br/>Spec intent and task inventory"] --> S1["S1 FINAL_RELEASE_GATE<br/>Spec convergence"]
    R1 & M1 & F1 & T1 & U1 & E1 & N1 & W1 & P1 --> S1
    S1 --> G0["G0 FINAL_RELEASE_GATE<br/>Frozen candidate verification"]
```

`G0` also explicitly requires the integrated browser audit of **A1**, the schema evidence of **D1**, and the complete commerce matrix of **C1**. These prerequisites are recorded directly in the gate manifest, even where the graph already makes them transitive.

### Production sequence

```mermaid
flowchart TD
    G0["G0 FINAL_RELEASE_GATE<br/>Verified candidate and rollback rehearsal"]
    G0 --> O1["O1 OWNER_GATED<br/>Approve and execute exact production SQL"]
    O1 --> D2["D2 BLOCKED_BY_MIGRATION<br/>Production schema and role readback"]
    D2 --> O2["O2 OWNER_GATED<br/>Approve exact release PR"]
    O2 --> G1["G1 FINAL_RELEASE_GATE<br/>Remote main and CI verification"]
    G1 --> G2["G2 FINAL_RELEASE_GATE<br/>Lovable build detection and preview proof"]
    G2 --> O3["O3 OWNER_GATED<br/>Lovable Publish"]
    O3 --> G3["G3 FINAL_RELEASE_GATE<br/>Production SHA and customer-path verification"]
    G3 -. "Separate optional cutover" .-> O4["O4 OWNER_GATED<br/>Live HitPay enablement"]
```

A failed gate stops that path. Fixes produce a new candidate and invalidate affected downstream evidence; they do not create an exception to the gate.

## 3. Execution ownership and evidence contract

Use one integration writer in this worktree. Other writers use isolated worktrees and receive exact file ownership. They must preserve other agents’ changes.

| Lane | Initial packets | Ownership boundary |
|---|---|---|
| Integration/root | A0, A1, S0, S1, release gates | Candidate integration, shared documentation, final verification |
| Commerce/database | D0, C0, R0, M0 | Money boundaries and migration proposals |
| Competition | F0, T0, U0 | Competition server functions and lifecycle tests |
| Delivery/platform | E0, N0, W0, P0 | Email, push, consent, SEO, telemetry and performance |

**Shared-writer restriction:** only one assigned writer edits `src/routes/api.public.webhooks.hitpay.ts`. Other lanes submit findings and test requirements to that owner.

**Runtime scheduling:** use one serialized finance queue per sandbox dataset. Concurrency tests deliberately create two database sessions inside that queue. Independent read-only audits can proceed concurrently.

Every packet returns:

- Candidate SHA, schema manifest/hash, environment identity, packet ID and timestamp.
- Exact command or interaction, expected result, observed result, and exit status.
- Sanitized database before/after evidence, provider reference where applicable, browser reload proof, and negative control.
- Requirement/task references, inspected diff, remaining failures and external blockers.
- Fixture cleanup/reconciliation result. Never remove financial audit evidence merely to reset a test.

Fixtures must be explicitly marked test data in an isolated environment. **HitPay sandbox mode does not authorize writes to the production Supabase project.**

## 4. Domain packets

### 1 — Agent 2 integration

**A0 — `READY_NOW`: prepare integration.**  
**A1 — `BLOCKED_BY_AGENT2`: verify, integrate and revalidate.** Prerequisite: A0 and a remotely available branch.

**Files and boundaries**

- `src/routes/__root.tsx`
- `src/routes/sessions.map.tsx`
- Agent 2’s reported `ProductDetail.tsx`, `BottomNav.tsx`, `HomeCompeteCard.tsx`, club `Competitions.tsx`, and map components; resolve their exact paths from the verified diff.
- `docs/ai/UI_FINDINGS.md`
- Existing UI tests named in Agent 2’s evidence.

**Sequence**

1. Preserve the current dirty configuration file. Record source tip and integration base.
2. Once networking and remote push are available, read the full remote SHA using `git ls-remote`.
3. Fetch that branch in the execution lane. Require fetched SHA = remote SHA = Agent 2’s handoff SHA. A suffix such as `326fb66c6` alone is insufficient.
4. Inspect merge base, complete commit range and changed files. Verify every DEF-01–08 claim against its implementation.
5. Integrate on the candidate branch through a reviewable merge. Resolve conflicts by preserving server contracts, authoritative pricing, authorization and route behavior.
6. Run Agent 2 regressions together with Wave 1 Store/MCP regressions.
7. Inspect integrated screens at 375px, plus reported narrow-width cases: navigation, product checkout controls, club creation, map attribution, focus handling, zoom and overlays.

**Exit:** exact integrated SHA, reviewed diff, backend contracts intact, and browser evidence for the integrated candidate. The reported 93/100 score does not transfer automatically.

### 2 — Store schema and migration readiness

**D0 — `READY_NOW`: package and investigate compatibility.**  
**D1 — `BLOCKED_BY_MIGRATION`: establish staging parity and replay proof.** Prerequisite: D0.  
**D2 — `BLOCKED_BY_MIGRATION`: production readback.** Prerequisite: O1.

**Exact migration package**

| Migration | Required preflight and postcondition |
|---|---|
| `supabase/migrations/20260912090000_admin_public_schema_metadata.sql` | Validate current `has_role`, function ACL and user-JWT invocation. Admin and super-admin-only positive controls; ordinary member, store manager and anonymous negative controls |
| `supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql` | Inspect all four dropped/recreated views, their dependencies, released metadata fields, raw-table grants and private helper ACL |
| `supabase/migrations/20260912120000_orders_paid_at.sql` | Validate nullable timestamp, index definition, existing-row behavior, write compatibility and timestamp semantics |
| Already-applied `20260912100658_10922cd4-721c-42f5-81f8-06c0ba1eebd8.sql` | Include its organizer and Flex protections in the staging baseline; prove they survive reconciliation |

**Functions and tools**

- `getStoreToday` in `src/lib/store-admin.functions.ts`
- `approveManualPayment`, `updatePaymentStatus` in `src/lib/admin.functions.ts`
- `requireAdmin` and `admin_list_tables` in `src/lib/mcp/tools/_admin.ts` and `admin-list-tables.ts`
- `scripts/migration-preflight-db.mjs`
- `scripts/verify-commerce-migrations.mjs`
- `scripts/verify-public-catalogue-boundary.mjs`

**Required sequence**

1. Capture applied migration identities **and definitions/checksums**. The maximum applied timestamp cannot identify all missing earlier migrations.
2. Inventory prerequisite objects, dependencies, grants, current column shapes and schema-cache behavior.
3. Freeze an ordered manifest with checksums, expected effects, lock/timeout considerations and recovery actions.
4. Run both fresh-schema replay and an upgrade from the observed production-shaped baseline.
5. Exercise Store reads and payment writes before and after `paid_at` exists.
6. Inject an order-update failure after payment success. Require visible reconciliation and safe retry, never false completion.
7. Trace every paid-order writer, including the webhook. Define first-confirmation timestamp semantics and prove replay cannot reset them.
8. Test catalogue list, PDP, wishlist, reviews, SEO, feeds and embeds as anonymous, authenticated and privileged callers. Check private metadata denial with known fixtures.
9. Verify `getStoreToday` timestamp fallback and business-day boundaries. Do not backfill historical payment times from guesses.

**Rollback:** rehearse application rollback against the forward schema. Do not drop `paid_at`, reopen private catalogue reads, or restore obsolete security functions. A failed transaction rolls back before commit where supported; committed changes recover through a reviewed forward repair. Verify backup/recovery capability before O1.

### 3 — HitPay sandbox checkout

**C0 — `READY_NOW`: repair contracts and prepare the harness.**  
**C1 — `EXTERNAL_PROOF`: certify the sandbox rail.** Prerequisites: A1, D1, C0 and a reachable isolated callback origin.

**Files/functions**

- `src/lib/commerce-quote.ts` — `calculateCommerceQuote`
- `src/lib/commerce-quote.server.ts` — `resolveCommerceQuote`, `persistCommerceQuote`
- `src/lib/commerce-order.server.ts` — `createQuotedOrder`
- `src/lib/commerce-payment.server.ts` — `requirePayableQuote`, `startQuotedStorePayment`
- `src/lib/guest-checkout.functions.ts` — `createGuestOrder`, `startHitpayGuestCheckout`, `getOrderByToken`
- `src/routes/api.public.webhooks.hitpay.ts` — POST handler
- `src/lib/hitpay-idempotency.server.ts` — event claim/release
- `src/lib/payment-debug.functions.ts` — receipt and rail diagnostics

**Harness order**

Authoritative quote → member/guest pricing → shipping → persisted immutable quote → inventory reservation → checkout intent/provider reference → signed callback → payment/order/fulfilment → receipt state → customer reload.

The callback must authenticate the **raw payload** and validate persisted amount, currency, reference and environment. Confirm the actual account’s configured webhook mechanism; current HitPay guidance documents dashboard-registered endpoints and raw-JSON HMAC verification. [HitPay payment guide](https://docs.hitpayapp.com/apis/guide/online-payments)

| Scenario | Required proof |
|---|---|
| Successful guest and member purchase | Same quote and integer-cent total across UI, order, provider and receipt |
| Double-click and two-tab checkout | No duplicate effective charge or inventory reservation; existing intent is reused where contracted |
| Duplicate and concurrent webhook | One effective settlement, fulfilment and entitlement effect |
| Return before webhook | Pending state; return URL cannot assert payment |
| Webhook before return | Paid state survives return and reload |
| Browser closed before callback | Server completes independently; later authenticated/token-authorized reload works |
| Expired quote/intent and abandoned checkout | Stale quote rejected; reservation cleanup is bounded and idempotent |
| Failed payment and late failure after success | Failure is visible; successful payment cannot be downgraded |
| Paid callback after cancellation/expiry | Explicit reconciliation; no silent fulfilment |
| Wrong signature, amount, currency, reference or mode | No financial mutation or entitlement |
| Provider retry after downstream DB failure | Recoverable claim/retry behavior; no second charge or lost fulfilment |
| Stock contention, final available unit | Two database sessions cannot oversell |
| Unauthorized order/guest-token access | Another customer cannot read, resume or mutate the order |

Use existing HitPay contract, retry, paid-order and idempotency suites as regression inputs. Simulator success and real provider callback success must remain separate evidence classes.

### 4 — Refunds

**R0 — `READY_NOW`: reconcile refund semantics and failure recovery.**  
**R1 — `EXTERNAL_PROOF`: sandbox refund certification.** Prerequisites: C1 and R0.

**Files/functions**

- `src/lib/refund/refund-order.ts` — `executeRefundOrder`, `refundOrder`
- `src/lib/refund/reconcile.ts` — `reconcileRefundState`
- `src/lib/refund/adapters/hitpay-online.ts` — `HitpayOnlineRefundAdapter`
- `src/lib/refund/rail.ts` — adapter contract
- `src/lib/admin.functions.ts` — `updatePaymentStatus`
- `src/lib/payment-audit.server.ts` — `logPaymentAudit`
- `supabase/migrations/20260904050000_refund_idempotency_ledger.sql`
- `specs/006-store-commerce-operations/contracts/refund-rail.md`

**Required work**

1. Reconcile partial/full states against the existing spec before changing the implementation.
2. Bind each idempotency key to the operation, order/payment, amount and relevant scope. Changed arguments under the same key must be rejected.
3. Enforce cumulative refunded amount ≤ captured amount, including concurrent requests with different keys.
4. Prove partial refund → second partial → remaining full refund, without prematurely marking the whole payment refunded.
5. Prove provider success followed by ledger-write or order-update failure recovers through reconciliation without refunding again.
6. Validate provider-returned amount and identity; a nonempty provider reference alone is insufficient settlement evidence.
7. Make inventory restoration follow the return policy. Restore only eligible quantities, exactly once. Do not automatically restock all goods for a partial monetary refund.
8. Test double-clicks, two admins, denied roles, provider rejection, timeout/ambiguous outcome, replay, and audit-write failure.

**Exit:** provider evidence, cumulative ledger balance, correct order/payment state, exact stock delta, durable audit and customer reload agree.

### 5 — Membership purchase and activation

**M0 — `READY_NOW`: trace pricing and lifecycle contracts.**  
**M1 — `EXTERNAL_PROOF`: activation, renewal and Store integration.** Prerequisites: C1 and M0.

**Files/functions**

- `src/lib/membership-billing.functions.ts` — `startMembershipCheckout`, `confirmMembershipCheckoutReturn`, `hitpayCancelRecurring`
- `src/lib/membership.functions.ts` — `resolveActiveMembershipTier`, `getMyMembership`, `requireTier`
- `src/lib/membership-transitions.ts`
- `src/lib/membership-emails.server.ts`
- HitPay webhook and `apply_membership_event` RPC
- `src/routes/membership.success.tsx`, `membership.billing.tsx`

**Proof**

- Tier and billing period resolve to authoritative pricing and disclosure.
- Verified sandbox payment activates exactly once across callback/return races.
- Persisted recurring subscription identity remains distinct from individual charge identities.
- Renewals extend entitlement once; duplicate or out-of-order renewal events cannot extend twice.
- Failed renewal, expiry, cancellation and cancel/renewal races follow the approved policy.
- An unauthorized/manual approval cannot activate a HitPay intent.
- A newly activated member makes a Store purchase with the correct discount after reload.
- Expired/cancelled membership stops granting benefits at the specified effective boundary.
- Email failure remains observable without undoing a valid activation.

C1 may use controlled entitlement fixtures to test quote resolution. M1 must additionally prove the real purchase → activation → discounted Store purchase chain.

### 6 — Flex league lifecycle

**F0 — `READY_NOW`: prepare league matrix and permission tests.**  
**F1 — `EXTERNAL_PROOF`: execute one full lifecycle and three league smokes.** Prerequisites: C1 and F0.

**Files/functions**

- `src/lib/flex-leagues.functions.ts` — `joinFlexDivision`, `startFlexEntryCheckout`, `proposeFlexMatch`, `acceptFlexMatch`, `declineFlexMatch`, `scanFlexMatchQR`, `reportFlexResult`, `confirmFlexResult`, `disputeFlexResult`, `organizerResolveDispute`, `closeFlexSeason`
- `src/lib/flex-rating.ts`
- `src/lib/public-flex-players.ts`
- `src/routes/flexmatch.$leagueId.$matchId.tsx`

**Proof sequence**

Discovery → eligibility/division → registration → payment if required → one `flex_players` row → challenge → opponent acceptance → schedule/venue → required attendance evidence → result → confirmation or dispute resolution → rating/history → standings → reload.

Use sanitized staging copies of the existing league configurations. Production lifecycle writes require separate explicit authorization.

Negative cases include self-pairing, nonparticipant actions, duplicate registration, unpaid entry, declined proposal, invalid score, unilateral confirmation, direct rating tampering and cross-league access. Prove repeated confirmation cannot apply ratings twice.

The other three leagues require discovery, eligibility/payment configuration, registration, public projection and standings smoke checks using each league’s actual format.

### 7 — Team league lifecycle

**T0 — `READY_NOW`: trace captain, roster and fixture contracts.**  
**T1 — `EXTERNAL_PROOF`: full team-season lifecycle.** Prerequisites: C1 and T0.

**Files/functions**

- `src/lib/leagues.functions.ts` — `registerForLeagueSeason`, `startLeagueTeamCheckout`, `approveRegistration`, `rejectRegistration`, `generateFixtures`, `enterResult`, `scheduleFixtureAsSession`, `closeLeagueSeason`
- `src/lib/league-roster.functions.ts` — roster mutations, `transferTeamCaptain`, fixture squad locking
- `src/lib/league-sheet-confirm.functions.ts` — `submitMatchSheet`, `confirmMatchSheet`, `disputeMatchSheet`, `reopenMatchSheet`
- `src/lib/public-league-teams.ts`
- `src/routes/leagues.$leagueId.console.tsx`

**Proof**

Captain creates team → adds eligible roster → registers → pays → organizer approves → valid fixtures generated → schedule → squad lock → score sheet → captain confirmations/dispute → standings.

Test roster minimum at fixture generation, duplicate team entry, captain transfer, removed players, cross-team edits, organizer scope and noncaptain signing. Score edits must invalidate previous confirmations. Regeneration must not silently destroy completed fixtures or results.

### 8 — Tournament lifecycle

**U0 — `READY_NOW`: identify the canonical paid-entry and bracket paths.**  
**U1 — `EXTERNAL_PROOF`: registration through champion.** Prerequisites: C1 and U0.

**Files/functions**

- `src/lib/tournament-registrations.functions.ts` — `registerForTournament`, `startTournamentEntryCheckout`, `approveRegistration`, `scheduleMatchAsSession`, `cancelTournamentRegistration`
- `src/lib/tournaments.functions.ts` — `generateBracket`, `updateMatchScore`, `submitTournamentMatchDispute`, `resolveTournamentMatchDispute`
- `src/lib/tournament-bracket.ts`
- `src/lib/tournament-bracket-runtime.functions.ts` — `previewTournamentBracket`
- `src/routes/tournaments.$tournamentId_.manage.tsx`

**Proof**

Registration → fee settlement → accepted entrants → bracket preview/generation → scheduling → score entry → advancement → final winner → persistent champion display.

Test unpaid exclusion, capacity, duplicate registration, byes, odd entrant counts, repeated score submission, competing writes, dispute locks and corrections after advancement. Require one occupant per bracket slot and consistent downstream matches.

The reported single registration is insufficient to prove advancement. Use explicitly labelled staging entrants without presenting them as real participation.

### 9 — Transactional email coverage

**E0 — `READY_NOW`: build the trigger-to-delivery matrix.**  
**E1 — `EXTERNAL_PROOF`: verify delivery outcomes.** Prerequisites: E0 and the relevant lifecycle packets.

**Files/functions**

- `src/lib/email/send.server.ts` — `sendTransactionalEmailServer`
- `src/lib/email/router.ts` — `resolveSender`, routing validation
- `src/lib/email-templates/registry.ts`
- `src/lib/membership-emails.server.ts`
- `src/routes/lovable/email/events.ts`
- Existing email-health and failure diagnostics.

For order confirmation, payment receipt, refund notice, match dispute and league registration, map:

**Committed business event → trigger → template → recipient rule → dedupe identity → provider message ID → delivery/bounce/failure event.**

Trace wrappers and `rpc("create_notification")` paths as well as direct sends. A missing direct insert is not evidence of missing coverage.

Use controlled recipients. Distinguish queued, provider-accepted, delivered and failed. Prove webhook replay cannot duplicate transactional mail, provider failure is visible, and retries do not rerun financial effects.

### 10 — FCM readiness

**N0 — `READY_NOW`: audit permission, registration and payload lifecycle.**  
**N1 — `EXTERNAL_PROOF`: physical-device verification.** Prerequisites: N0, A1 and D1.

**Files/functions**

- `src/lib/fcm.ts` — `requestPushPermission`, `getDeviceToken`, `bootFcmAfterAuth`, `unregisterDevice`
- `src/lib/fcm.functions.ts` — registration, unregistration and topic functions
- `src/lib/fcm.server.ts` — `buildFcmPayload`, `sendFcmMessage`
- `public/firebase-messaging-sw.js`
- `src/routes/admin.push-diagnostics.tsx`

Test grant, deny, dismiss, unsupported platform, blocked storage, rotation, reinstall, logout and account switching. Prove one user cannot attach another user’s registration or receive private notifications after logout.

On each supported release platform, verify foreground, background and supported closed-app delivery; click navigation; duplicate suppression; and denied-permission fallback.

Audit invalid-registration cleanup against current Firebase guidance. `INVALID_ARGUMENT` also indicates malformed payloads and must not automatically delete a valid registration. [Firebase registration guidance](https://firebase.google.com/docs/cloud-messaging/manage-tokens?hl=en)

**Exit:** provider acceptance plus observed device receipt and correct action. API success alone does not pass.

### 11 — AdSense, SEO and consent

**W0 — `READY_NOW`: audit and repair the existing system.**  
**W1 — `EXTERNAL_PROOF`: account/CMP/crawler readiness.** Prerequisite: W0.

**Files/functions**

- `src/components/ads/AdSenseLoader.tsx` — `getAdsConsent`, `setAdsConsent`
- `src/routes/__root.tsx`
- `src/components/settings/ConsentManagementSettings.tsx`
- `src/lib/seo-public-meta.ts`, `seo-jsonld.ts`
- `public/ads.txt`
- `scripts/adsense-probe.mjs`, `scripts/seo-audit.mjs`
- `specs/010-adsense-monetisation/`

**Checks**

- Identify the existing CMP, consent store and tag loader; retain one authoritative integration.
- Observe first visit, denied, accepted, withdrawn and storage-unavailable states.
- Measure consent initialization relative to tag loading, network requests and hydration.
- Verify the account’s publisher identity and `/ads.txt` contents/type; request a nonsense path as a negative control.
- Inspect server-returned HTML for title, description, canonical, locale metadata and structured data.
- Validate real product price/availability claims; exclude private, admin and preview content.
- Check missing products, backend failures, redirects, soft 404s and SSR/client disagreement.
- Verify sitemap/canonical origin and staging `noindex` behavior.

Google requires a certified TCF-integrated CMP for personalized ads in the EEA, UK and Switzerland. Confirm the actual deployed/account configuration; an application toggle does not establish this. [Google CMP requirements](https://support.google.com/adsense/answer/13554116?hl=en)

W1 records current account/CMP and crawler evidence. Candidate-specific consent/SEO browser proof belongs in G0/G2; changed production URLs require follow-up crawler evidence in G3.

### 12 — Cloud performance and database pressure

**P0 — `READY_NOW`: capture a bounded baseline and prepare remedies.**  
**P1 — `BLOCKED_BY_MIGRATION`: verify representative staging workload.** Prerequisites: P0, A1 and D1.

**Files/functions**

- `src/lib/analytics.ts`
- `src/integrations/supabase/user-realtime-hub.ts`
- `src/hooks/use-realtime-notifications.ts`
- `src/lib/admin-analytics.functions.ts`
- `src/lib/admin-operations-registry.ts`
- `scripts/test-prune-thresholds.mjs`
- `scripts/check-seo-history-retention.mjs`

**Profile**

- Actual instance resources, connections, CPU, memory, I/O and table/index sizes.
- `analytics_events`, `client_errors`, occurrence/drop/prune records: growth, ingest amplification and retention.
- Query frequency, total execution cost, slow-query plans, N+1 requests and unbounded scans.
- Realtime subscribers across mount/unmount, navigation, reconnect and logout.
- Poll intervals, backoff, duplicate polling and background-tab behavior.
- Installed cron definitions, overlapping runs, last outcomes, backlog and retention.

Use normalized `pg_stat_statements` and matching observation windows. Run expensive execution-plan probes on staging; propose composite indexes only from observed predicates and plans. [Supabase inspection guidance](https://supabase.com/docs/guides/observability/inspect)

Agree measurable budgets before comparison. Replay representative journeys and compare latency, database work and subscription counts. Test retention boundary rows and repeat execution. Production deletes, new indexes and cron changes join the exact owner-approved SQL manifest.

### 13 — Spec Kit reconciliation

**S0 — `READY_NOW`: build the complete intent/evidence inventory.**  
**S1 — `FINAL_RELEASE_GATE`: close convergence against the candidate.**

**Files**

- `.specify/memory/constitution.md`
- `specs/ALL-SPECS-COORDINATION.md`
- `specs/001-*` through `specs/011-*`: each `spec.md`, `plan.md`, `tasks.md` and referenced contracts
- `docs/ai/CONVERGENCE_STATE.md`
- `docs/ai/RELEASE_EVIDENCE.md`
- `docs/ai/WORK_QUEUE.md`
- `AGENT_RESUME_GUIDE.md`, `HANDOFF.md`, release pointers and QA matrix.

**Required procedure**

1. Map every remaining task and every checked claim affected by this release to a requirement, source boundary and evidence obligation.
2. Establish the full chain for each applicable spec:  
   `/spec-specify → /spec-clarify → /spec-plan → /spec-tasks → /spec-analyze → /spec-implement → /spec-converge`.
3. Preserve valid existing artifacts. Repair missing prerequisites through their owning stage.
4. Run convergence only after implementation and direct source inspection.
5. Classify findings as `missing`, `partial`, `contradicts` or `unrequested`, with severity and FR/SC/acceptance references.
6. Append new monotonic task IDs under a new `Phase N: Convergence`. Do not rewrite, renumber or delete historical tasks during convergence.
7. Implement appended work, verify it, then repeat convergence.
8. If converged, leave `tasks.md` byte-for-byte unchanged and report coverage counts.
9. Reconcile stale release pointers and evidence labels through the separate documentation packet.

**Completion means complete traceability and satisfied release requirements.** It does not mean blindly checking all boxes or treating future business outcomes as implementation tasks.

The `/spec-converge` skill was loaded for planning; a full convergence invocation was not performed in this read-only turn.

### 14 — Release and deployment

| Packet | Tier | Prerequisite | Required action and proof |
|---|---|---|---|
| **G0** | `FINAL_RELEASE_GATE` | All convergence packets | Freeze candidate SHA, migration hashes, evidence manifest and rollback build. Run integrated verification |
| **O1** | `OWNER_GATED` | G0 | Owner approves exact production SQL, environment, operational window and recovery procedure; approved executor applies only that manifest |
| **D2** | `BLOCKED_BY_MIGRATION` | O1 | Re-read production schema, function definitions, grants, role behavior, cache visibility and security guards |
| **O2** | `OWNER_GATED` | D2, G0 | Owner approves exact release PR and scope |
| **G1** | `FINAL_RELEASE_GATE` | O2 | Merge through repository policy. Verify resulting remote `main` SHA, ancestry and CI |
| **G2** | `FINAL_RELEASE_GATE` | G1 | Observe Lovable’s reported source/build independently; verify preview version and actual affected paths |
| **O3** | `OWNER_GATED` | G2 | Owner authorizes Lovable Publish for the verified build |
| **G3** | `FINAL_RELEASE_GATE` | O3 | Verify `ilwirsports.app` version, runtime behavior, monitoring and external deployment evidence |
| **O4** | `OWNER_GATED` | Separate approved cutover dossier | Live HitPay keys/mode and any real-money certification. Remains closed by default |

**G0 verification**

- Reviewed integrated diff and migration compatibility matrix.
- Focused regressions, complete unit suite, direct TypeScript, relevant lint and production build.
- Classify skips by requirement; no required integration test can be silently counted as passing.
- Preserve required build prechecks. Where Windows wrappers fail, use a capable CI host or prove equivalent checks; bypassing the wrapper alone is insufficient.
- Real browser gates, including 375px layouts, accessibility, reloads, and empty/loading/restricted/error/success states.
- All money, competition, delivery and resource evidence bound to the candidate.
- Rehearsed rollback compatible with the tightened production schema.

**G1–G2 version chain**

Record separately:

`tested candidate SHA → approved merge SHA → remote main SHA → Lovable reported source/build → preview version`.

If merging creates a different commit or incorporates new changes, rerun the affected candidate gates on that exact result. Any unexplained SHA difference stops publication.

Lovable inspection must not invoke or prompt its agent. If build initiation requires agent interaction or credits, obtain exact current-request authorization first.

**G3 production checks**

1. Fetch `https://ilwirsports.app/version.json` without relying on a stale cache.
2. Match it to the expected published artifact and inspect an asset/build identifier.
3. Verify actual Store, membership, competition, admin-denial and public catalogue paths.
4. Check unauthorized requests and nonexistent routes; generic HTTP 200 responses do not establish correctness.
5. Inspect console/server errors, webhook reconciliation, email failures, subscription churn and database pressure.
6. Recheck production ads/consent/SEO and crawler evidence where changed.
7. Any production write-based smoke test requires explicitly approved fixture IDs, operations and cleanup scope. Staging authorization does not carry over.
8. Record final production state separately from Git and preview state.

**Rollback triggers:** incorrect money, unauthorized access, catalogue leakage, broken critical navigation, sustained resource regression, or version mismatch. Stop affected operations through verified existing controls, preserve evidence, and use the rehearsed compatible rollback or forward repair.

## 5. Recommended dispatch order

1. Start **A0, D0, C0, R0, M0, F0, T0, U0, E0, N0, W0, P0 and S0** as bounded preparation packets.
2. Prioritize the payment/order write split, metadata role contract, partial-refund handling and consent initialization.
3. Complete **D1** while waiting for Agent 2; integrate **A1** once its remote SHA is verified.
4. Freeze the integrated staging build. Run **C1**, then the serialized membership, refund and competition journeys. Collect delivery evidence during those runs.
5. Complete physical-device, Google/account and resource gates; run **S1** and **G0**.
6. Proceed through the owner and deployment gates in order.

There is no defensible release date until Agent 2 availability, staging access, provider/device evidence and owner gate timing are established.

## Check-out

**DID:** Produced the 14-domain DAG, execution packets, migration/recovery strategy and release gate sequence.

**EVIDENCE:** Verified local branch/tip/status; inspected named source boundaries, migrations, handoffs and task ledgers; recounted Specs 001–011; checked relevant official provider guidance.

**FAILED:** Brain MCP approval was unavailable; direct local brain search succeeded. GitHub remote verification failed. The configured Fable planning call failed, so this is the **Astra-owned v1 plan**, not an independently approved plan.

**BLOCKED:** Runtime and release execution require the environments, remote SHA, external evidence and owner approvals named above.

**NOT DONE:** No edits, commits, tests/builds, migration execution, provider transactions, device tests, deployment, full Spec Kit convergence, or bus/handoff writes.

**NEXT:** Dispatch D0/C0/R0 first while A0 prepares Agent 2 integration.

| Skill | Invoked how | What it changed |
|---|---|---|
| `fable-5.1-intelligence-superpowers` | Loaded `SKILL.md` | Required source inspection and separate observed/proposed claims |
| `codex-orchestration` | Loaded skill and attempted configured planner tool | Exposed failed planner route; no independent approval claimed |
| `spec-converge` | Loaded full workflow for planning | Enforced prerequisites, append-only findings and traceable task closure |

**Self-score: 8/10 for planning completeness; runtime and independent-review evidence remain outstanding.**

