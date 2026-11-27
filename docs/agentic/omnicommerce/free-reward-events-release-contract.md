# Free claim and issued reward canonical events

## Status and integration boundary

This is the Agent02 forward implementation and Agent05 release contract. The exact candidate passed **20/20 native PostgreSQL 18.6 groups**, exit 0, at 2026-11-25T01:16:34.645Z. It remains an unversioned, unapplied production candidate. No provider call, customer campaign, production migration, main promotion or Lovable deployment was performed by Agent02. The prerequisite immutable-issued-terms and scope SQL bytes are unchanged.

The SQL uses the existing `store_audit_log`, `store_omni_events_v1`, `omni_append_event_v1` and consumer delivery infrastructure. It creates two private trigger functions and two row triggers, and extends the installed canonical shape constraint. It creates no table, queue, customer endpoint, message sender or download event.

| Proposal file | Exact proposed integration target |
| --- | --- |
| `free-reward-canonical-events-candidate.sql` | `docs/agentic/omnicommerce/free-reward-canonical-events-candidate.sql`, then an Agent05-assigned forward migration after review |
| `test-omnicommerce-free-reward-events-native-pg.sh` | `scripts/test-omnicommerce-free-reward-events-native-pg.sh` |

This is additive. Do not replace the existing producer migration or re-create the free-reward core. The actual deployed migration inventory and migration number remain Agent05's responsibility. The candidate requires the core grant table, the enabled immutable-issued-terms guard, the existing canonical append function/view, and the enabled canonical immutability trigger. It fails if those prerequisites are missing.

## Exact producer contract for root and Agent04

Both events retain the existing canonical envelope: `schema_version = 1`, a UUID `event_id`, aggregate kind and UUID identity, positive aggregate revision, database transaction identity, append occurrence time, and `omni:v1:<kind>:<id>:<revision>` idempotency key. The unchanged append function allocates the revision under its per-aggregate transaction lock. An ordinary first creation has revision 1.

| Fact | Source and firing condition | Aggregate | Payload, exact keys |
| --- | --- | --- | --- |
| `free_claim.created` | `AFTER INSERT FOR EACH ROW` on `public.free_claims` | `free_claim`, ID `NEW.id` | `claim_id`, `order_id`, `product_id`, `variant_id`, `claimed_at` |
| `reward.issued` | `AFTER INSERT FOR EACH ROW` on `public.commerce_free_reward_grants` | `reward_grant`, ID `NEW.id` | `grant_id`, `source_claim_id`, `source_order_id`, `source_product_id`, `policy_revision`, `issued_at`, `expires_at` |

All IDs and policy revisions are PostgreSQL UUIDs rendered as JSON strings. Times are the stored `timestamptz` values rendered as JSON strings with offsets and PostgreSQL precision; consumers must accept offset timestamps rather than requiring a literal `Z` suffix. `claimed_at` is the claim's stored `created_at`. `issued_at` and `expires_at` come from the issued grant. The envelope's `occurred_at` is append time, **not commit time**. Availability to another transaction is the proof that the source mutation committed.

The reward trigger reads and SHARE-locks the referenced claim while copying its order ID. The claim must belong to `NEW.user_id`, match `NEW.source_product_id`, and be an account claim with no `email_hash`. A contradiction raises `23514 / OMNI_REWARD_EVENT_SOURCE_INVALID` and aborts the insert/claim transaction. These conditions match the existing private issuer's relation; they do not introduce a public grant path.

The payload deliberately omits account/contact details, raw email, email hash, guest token, shipping data, percentage, reward code, currency, costs, evidence, eligible target scope and current-policy data. The owning account and fixed public terms are recoverable through the grant ID and source relations under the appropriate authority. Event data is not a delivery instruction.

### What these events prove

An actual new claim produces a claim event, including guest claims and claims for which no reward is issued. An actual inserted grant produces a reward event. The existing claim transaction inserts a claim, creates a digital entitlement where applicable, and calls the private issuer; when a grant is inserted there, the claim event, entitlement event where applicable, and reward event share its database transaction identity.

An exact claim retry returns the existing receipt before inserting anything. The private issuer uses `ON CONFLICT(user_id) DO NOTHING`; a conflict has no inserted row and therefore no reward trigger invocation. A second actual claim may produce a second claim event while reusing the account's existing grant. Disabled/missing policies, guests, blocking paid-order history and existing welcome reservations do not acquire a fabricated issuance event.

No event is synthesized for existing claims or grants. Historical grant reads remain available independently of whether a historical event exists. A future separately authorized maintenance operation that actually inserts a grant would be recorded as an insertion at that time; this proposal does not add such an operation or rewrite history.

PostgreSQL documents that row triggers run for affected rows, `ON CONFLICT DO NOTHING` avoids inserting the row, and the trigger and triggering statement execute in the same transaction and roll back together. See the primary documentation: [trigger behavior](https://www.postgresql.org/docs/18/trigger-definition.html), [CREATE TRIGGER](https://www.postgresql.org/docs/18/sql-createtrigger.html), and [INSERT / ON CONFLICT](https://www.postgresql.org/docs/18/sql-insert.html).

### What remains unchanged

The migration copies PostgreSQL's deparsed installed `store_audit_omni_v1_shape` expression and ORs it with the full canonical envelope for the two new event/aggregate pairs. It does not re-list or replace the installed categories, so a separately approved producer category cannot disappear because this proposal copied an older list. The dynamic expression is read from `pg_constraint`, not supplied by a caller. The resulting constraint is validated in the same transaction.

It first locks `free_claims`, then `commerce_free_reward_grants`, then the audit table. Acquiring the audit DDL lock first could block a claim's audit insert while subsequently waiting for the same claim's source table. Runtime trigger lock order is the existing business operation followed by the existing aggregate event lock; the reward trigger also takes a SHARE lock on its already-referenced claim before appending.

The existing append function, immutable event trigger, view, grants, RLS, every old producer function and trigger, claim RPC, private issuer, quote RPC, finalizers and welcome ledger stay unchanged. The new trigger functions have `SECURITY DEFINER`, an empty search path and no EXECUTE grant to PUBLIC, anon, authenticated or service_role. Existing grant immutability and the auth.users deletion cascade remain in force. A source deletion does not erase a past canonical creation fact; consumers must re-read the current source before deciding any present-day action.

## Required Agent04 consumer compatibility gate

**Do not activate these producers against the current active consumer without agreeing how unsupported events are retained or reconciled.** The existing consumer already discovers arbitrary schema-v1 canonical rows. It will complete these two types with zero workflow runs, `article_research = not_applicable`, and evidence `dispatch_only_not_publication_or_provider_delivery`. A later workflow does not automatically re-read such completed deliveries. The dispatch query also requires an event to be at or after that workflow's `active_since`.

This is a material deployment-order issue, not a new-queue requirement. Agent04 must deliver either a compatible handler before discovery is enabled for these types, or an explicit source-ledger reconciliation/retention contract that recovers already completed no-op deliveries without duplicating journey stages. Merely extending an enum is insufficient. Do not fabricate historical source events or reinterpret existing no-op receipts as successful customer contact.

| Current source gate | Precise compatibility work owned by Agent04 |
| --- | --- |
| `20261124223300_omnicommerce_canonical_event_consumer.sql`, claim lines 33–39 | Discovery is not restricted to known event names. Agree unsupported-event handling and deployment ordering. No new producer queue is necessary. |
| Same migration, dispatch lines 68–91 | Preserve exact source identity, aggregate lock and lease checks. These creation facts are historical, unlike superseded catalog snapshots. |
| Same migration, dispatch lines 113–125 | Preserve dispatch-only receipt meaning, workflow idempotency and lease-guarded commit. Existing no-op completions must remain distinguishable from later journey work. |
| `20261124183050_omnicommerce_workflows.sql`, table line 7 and control lines 111–119 | A forward change must explicitly admit an agreed trigger and applicable action/condition contract. Existing product-public/article-research rules are unsuitable for a reward journey. |
| `src/lib/omni-workflow-policy.ts`, `triggers[]` lines 2–18 | Coordinate TypeScript/schema/tool acceptance with SQL. The inspected canonical tick has no separate typed canonical-event event-name enum. |
| `src/lib/article-autopilot.server.ts`, lines 226–242 | Existing tick claims and dispatches behind the canonical flag. Its `completed` receipt does not prove a workflow ran or a provider accepted anything. |
| `src/lib/free-to-paid-journey-policy.ts` | This is a preview decision only. An authoritative adapter, durable account + journey-family + stage reservation, current observations and owner-approved activation are still required. |

For a reward journey observation, map `payload.grant_id` to the actual immutable grant, `payload.source_order_id` to its source free order, `payload.issued_at` to the grant's issuance time, and `payload.policy_revision` to its issued terms. Re-read the grant, source claim/order, account ownership and shared welcome ledger. Check that the current relational binding matches the event's captured binding; a missing/deleted/contradictory source must not authorize a receipt or contact. Resolve current conversion, reservation, redemption, expiry and consent/suppression through their existing authorities. A persisted grant/event alone does not prove an eligible paid cart or fresh marketing consent.

Later contact must use the existing owner-approved campaign/consent/cap/provider-start machinery and durable stage identity. Keep accepted provider IDs, suppressed outcomes and ambiguous outcomes distinct. A canonical event ID or campaign ID alone is not the account + journey-family + stage dedupe contract. This proposal changes no consumer, workflow, campaign or provider file.

## Truthful own-account reward receipt handoff

The existing `getMyFreeProductReward` read is the appropriate starting point for root/Agent03's separately owned receipt work. The event producer does not expand the browser claim response or send a message.

An own-account read should derive identity from the authenticated session; read the actual grant; expose its source claim/order binding, issuance time, original public terms and explicit current state; and keep cost/evidence/scope details private unless a separately approved customer-safe projection needs them. Do not accept a user ID from the browser as receipt authority. Missing authority or a read failure is an unavailable state, not invented absence or success.

At claim success, compare the just-completed claim/order to `grant.source_claim_id` and its source order. An older existing grant must not be presented as newly earned by a second claim. An issued reward is recoverable by the same authenticated account after a lost response, even if the claim response never included it. Percentage, expiry and allowed terms come from the immutable issued snapshot. A null-cart quote of `available` reports grant state; it does not establish eligibility of a particular paid purchase.

`reward.issued` is not `reward.redeemed`, `reward.delivered`, an email receipt, a browser conversion or download completion. Download authorization, ticket redemption and byte delivery remain a separate authority decision, unchanged here.

## Executed native verification

The standalone harness requires local `psql`, `createdb`, `dropdb`, Bash, GNU `timeout`, `awk` and `sed`; it optionally uses `rg` with a grep fallback. It unsets libpq connection overrides, accepts no target connection string, creates a uniquely named disposable local database and drops only that database on exit. Its stock, claim, reward, welcome, producer append and consumer functions are loaded from the actual repository SQL files.

It uses the established gift bootstrap plus exact inventory functions, gift migration, welcome follow-ups, reward core, immutable follow-up and the now-integrated scope follow-up. The scope layer uses the same faithful collection enum/table/FK fixture as the separate scope suite. Both explicit legacy variant-only issuance and an actual scoped grant insertion are covered, while the event SQL itself reads only shared core columns. Additional fixture columns/tables/FKs provide the relations read by the full canonical producer. The current workflow table/check definitions are extracted up to the first control function; the actual consumer migration is loaded in full. XP/membership helpers and a small conditional digital-entitlement helper remain explicitly scoped fixtures. Thus entitlement event transaction coupling is tested, but full digital authorization, downloads, production checkout, provider acceptance and customer delivery are not claimed.

The 20 assertion groups cover:

1. Forward-only install: an actual pre-existing grant gets no synthesized event, and complete existing function/trigger/ACL/RLS/view snapshots remain unchanged.
2. Physical claim: exact minimal claim/grant payloads, shared transaction identity, stock decrement and no invented entitlement or paid-order transition.
3. Exact retry and cross-account idempotency refusal with complete before/after logical row equality.
4. A second actual claim, repeated private issuance and explicit grant `ON CONFLICT DO NOTHING`, each without a duplicate grant/event.
5. Guest digital claim and entitlement event in one transaction, no reward/contact payload, exact guest replay.
6. Disabled and missing policies without a false reward event.
7. Blocking paid-order and welcome-reservation history without a reward or changed welcome reservation.
8. Explicit rollback of claim, stock, grant and canonical rows.
9. Forced claim-event and later reward-event audit failures, each rolling back the complete business transaction, including the scoped entitlement insert.
10. Private function ACLs, direct grant-write refusal, canonical view access and restrictive audit RLS despite a permissive legacy fixture policy.
11. Immutable canonical rows and grant terms, rejected event/aggregate pairs, no-op grant UPDATE silence.
12. Policy disable/re-enable and grant reads without issuance duplication or changed issued terms.
13. Contradictory source-account binding refusal with zero persisted effects.
14. All sixteen existing aggregate/event pairs generated by the unchanged real producer triggers after extension.
15. Separate-session same-key contention with observed advisory wait, one claim/grant/event, and no uncommitted row visible to discovery.
16. Separate-session same-account contention across distinct products and keys, proving two real claims but one grant/reward event.
17. Late committed events discovered once, exact current dispatch-only receipts and the still-unexpanded workflow schema gate.
18. Expired consumer lease, rotated token, old-worker rejection and completed-lease replay without modifying canonical history.
19. Actual scoped-grant insertion preserves its approved snapshot; the existing account-deletion cascade does not delete the past issuance event.
20. Final exact payload-key/privacy/semantics and private definer ACL checks.

Negative mutation tests compare the full relevant logical state, including orders, lines, stock, claims, grants, policies, welcome ledger, audit, entitlements and consumer receipts/runs. Contention uses FIFO barriers and `pg_stat_activity` / `pg_blocking_pids`, with bounded polling, statement/lock timeouts and a 25-second outer worker lifetime. There are no timing-only race assertions or long sleeps.

The consumer expectations deliberately describe today's implementation. Agent04's approved consumer extension will need its own focused additions and must deliberately revise the no-op/schema-gate expectations. This harness is not proof that a journey reservation or customer communication exists.

The executed disposable-database command is:

```sh
bash scripts/test-omnicommerce-free-reward-events-native-pg.sh
```

The first run at 2026-11-25T01:13:15.706Z failed after four passing groups because its guest fixture called the deliberately private claim RPC as anon. The real application uses its service client with no authenticated subject for guest claims. The corrected harness uses that exact caller and adds a direct-anon refusal with complete state equality; no production SQL, ACL or existing assertion was weakened. The second run started at 2026-11-25T01:16:04.295Z and completed all 20 groups successfully. Both run receipts and logs are retained separately in the Agent02 recovery checkpoint.

Exact applied SQL SHA256: `8bb2a2e4f0d7a6d697a5b912a89f0f03e416a2fb3ddc1852d04fec79e0e5c6a7`. Final harness SHA256: `8bac2b8185363feadf29ca599d4865baf4994ad57fc018bc592f612b98a887ca`. The original failed harness hash was `95aca0ae04d7ae4424778bb9359a37212f3b8c1a02011dc8b946232558d4c3eb`; its failed run is not counted as a passing suite. Previous 25-group immutable and 40-group scope runs overlap this prerequisite chain and must not be added as unique acceptance checks.

## Reviewed source identities and evidence

| Source | Reviewed identity |
| --- | --- |
| `context/free-reward-event-receipt-contract-review.md` | Parent-provided read-only boundary review, read before implementation |
| `docs/agentic/omnicommerce/free-reward-core-candidate.sql` | Git blob `07b4345796d50f0cdea1b65fabd9a27c108a4c6d`; grant/issuer lines 19–35 and 84–102; actual claim insert/issuer lines 416–424 |
| Immutable-issued-terms candidate | SHA256 `17d87c27c95291482ad73364ded74ccaecdd85dc73d6e2ae874912d6ac62e6b1`; parent separately reports the real immutable suite passed 25/25; this is not an event-suite result |
| Scope candidate | SHA256 `15f45d101b6f28a898aa97596a468ef09bbd8368e210684a15ad3a9a44717669`; parent separately reports the real combined scope chain passed 40/40 on PG18.6 at 2026-11-25T01:02:36.244Z; this is not an event-suite result |
| `20261124223200_omnicommerce_canonical_event_producer.sql` | Git blob `44f33b1547ad14ab7502e5d24bbf55cdcf2d7e7e`; shape 15–33, immutability/view 48–65, append 69–84, existing triggers 86–243, private ACLs 245–254 |
| `20261124223300_omnicommerce_canonical_event_consumer.sql` | Git blob `c1a2c1d971c569a584c6ce969128673b0792ec7c`; claim 26–54, dispatch 56–134 |
| `20261124183050_omnicommerce_workflows.sql` | Git blob `5237e678945ac1594666b0a4342de8b6b7ca43bc` |
| `src/lib/omni-workflow-policy.ts` | Git blob `2da8f00b17761f41b02c318bfa9fbad6100c4a98` |
| `src/lib/article-autopilot.server.ts` | Git blob `b91cc8ecf50b6b5b7ce07b13dffe2b9fa0cf6acd` |
| Original free-claim schema, `20261003102000_free_claim_rail.sql` | Git blob `d9b3d7531b11ce9fc7e6d85ca6c7c79a7f6ee359`; source identity/FKs/timestamp and ACLs 38–69 |

Independent agent `/root/publication_integration_review` reviewed the exact 115-line SQL and full original native harness, then independently approved the bounded guest-caller correction against the actual core ACL and application caller. The bounded static verdict has no open P0/P1/P2 findings. The initial static review missed the guest fixture caller mismatch; actual native execution exposed it and the correction was reviewed and retested. The final applied pin and execution receipt require the separate final handoff verdict. No review or native run is production migration or journey activation approval.

## Release and live acceptance boundary

Agent05 must allocate a unique forward version, verify the target canonical definitions/ACLs and predecessor chain, inspect current locks, rehearse the exact final bytes and recoverability, and record transactional migration history. The SQL has bounded 5-second lock and 30-second statement timeouts. Agent04 must first resolve the unsupported-event discovery gate described above. Do not deploy the producers on the assumption that a later handler will recover completed no-op deliveries automatically.

After the coordinated release, use approved QA identities and sandbox flows to verify one actual claim fact, one qualifying grant fact, exact retry silence, guest/no-policy no-grant cases, and actual consumer receipts. An applicable journey must additionally prove fresh consent/conversion/expiry eligibility, durable account-stage deduplication and separately approved provider acceptance. No customer send or real-money activation is authorized by this package. Check the existing Lovable project imported and serves the exact accepted release; an event row or successful cron alone is not live feature acceptance.
