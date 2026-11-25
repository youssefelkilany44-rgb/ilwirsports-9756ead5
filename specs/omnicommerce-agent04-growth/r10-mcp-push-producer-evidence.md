# R10 MCP push producer draft and approval compatibility

Status: **FIXED LOCALLY**. Source, focused adapter tests and disposable PostgreSQL 17.6 proof are complete for this slice. Independent review, integrated full guard, production migration, deployment and real delivery remain separate gates.

## Scope and ownership

Base: `c5430434c9af4acf9e5431e3f6d2199b4847b3fb`. Worktree: `D:/app/ilwir-omnicommerce-agent04-producers-r10`; branch: `feat/omnicommerce-04-producers-r10`. Frozen journey `86aff949fd12114fb8bc7e6069baffbc6f4ca52f` and its old worktree were not edited.

This corrects the independent review's P2: `admin_send_promo_campaign` and `admin_broadcast_product_launch` attempted direct queued/scheduled INSERTs rejected by the new canonical draft-only guard. The promo producer also accepted copy above the canonical 80/240 limits. The global guard remains intact.

Owned source: the two existing domain handlers, new `_push-producer-draft.ts`, additive `mcp-push-producer-drafts.sql`, their two focused suites and native fixtures. No central registry, historical migration, frozen approval/delivery SQL, broadcast cron, root UI, journey, finance, article, email registry or analytics edit is included.

## Resulting operator flow

| Step | Behavior and evidence |
|---|---|
| Producer preview / promo dry_run | Read-only selector/content/source preview. No campaign, nonce, cap reservation, audit mutation, canonical approval or provider call. Recipient estimates are account estimates only. |
| Confirm producer token | Saves one draft with its required audit, nonce and immutable creation receipt in one transaction. Tokens are actor/tool/target/intent/source-bound. Confirmation scope is explicitly `save_draft_only`. |
| Explicit next request | Returned `next_tool` names existing `admin_campaign_action`, with `action:"schedule"`, saved `campaign_id`, explicit ISO schedule or null, and the audited reason. It contains no automatic approval token. |
| Canonical preview and confirmation | The caller explicitly requests and reviews the saved revision/content/schedule/frozen eligible users, then confirms the separate canonical token. Existing root policy/runtime gates, consent, registrations, quiet hours and shared delivery caps remain authoritative. |
| Recovery / inspection | Same-token replay recovers only the committed receipt and current campaign status, including after expiry. It does not resend. Queue state, provider acceptance and device proof are distinct; provider/device fields here are `not_read`. |

An unspent old producer token cannot be silently upgraded to this new draft contract or canonical dispatch approval. Both tool names remain registered. Unsupported launch channels are returned as not queued; even push has `channels_queued:[]` for the draft-creation action. A new product-launch draft requests no automatic schedule; the separate approval explicitly selects timing. No copy is silently truncated.

Product publication, active/visible status, unarchived/non-draft ownership, title, slug, exact finite integer nonnegative price and supported MYR/SGD/USD currency are verified. Unknown price/currency has no zero/MYR fallback. The immutable product snapshot is signed even when custom copy is supplied. Product-bound copy and source identity cannot be detached by editing the created campaign; schedule remains an independently approved canonical choice.

## SQL contract and transactional behavior

All new RPCs are service-only and call the existing strict transactional admin authority (admin/super_admin). New receipt/admission tables have RLS, no anon/authenticated privileges and service SELECT only; functions own writes.

```sql
omni_preview_mcp_product_launch_cap(p_actor uuid) RETURNS jsonb;

omni_get_mcp_push_draft(
  p_actor uuid, p_tool text, p_nonce text,
  p_fingerprint text, p_intent_fingerprint text
) RETURNS jsonb;

omni_save_mcp_push_draft(
  p_actor uuid, p_tool text, p_nonce text,
  p_fingerprint text, p_intent_fingerprint text,
  p_payload jsonb, p_source_product_id uuid, p_source_snapshot jsonb,
  p_target_segment text, p_channels_not_queued jsonb,
  p_reason text, p_trace_id text
) RETURNS jsonb;
```

- The save RPC validates the exact bounded payload/selector, inserts only `status='draft'`, inserts the mandatory audit, consumes the existing nonce ledger and records one immutable receipt. Any failure rolls back all four effects. Trace IDs and reasons are bounded; signed tokens are never written to audit.
- Receipt recovery verifies the original actor/tool/fingerprints, nonce-to-campaign binding and required audit ID/action/fingerprint. Missing or inconsistent evidence returns an explicit unknown/reconciliation failure, never an invented success or a new request.
- `omni_mcp_push_draft_receipts` preserves the exact creation payload/source/audit. `omni_mcp_product_launch_admissions` records actual canonical admission time; both reject UPDATE/DELETE.
- The old `admin_queue_product_launch_campaign` signature is retained with an explicit `PRODUCT_LAUNCH_CANONICAL_DRAFT_REQUIRED` failure. It cannot queue or spend an old token. Its historical read-only reconciliation function remains unchanged.

### Cap and lock order

The existing `ilwir.product_launch_campaign_cap` advisory lock still serializes launch confirmations. New launch drafts reserve this admission scope; otherwise two drafts could both pass the old active-campaign count and later queue. Canonical approval checks the rolling 24-hour window again, under the same lock, and records a fresh admission timestamp even when the draft is older than 24 hours. Counts observe legacy active non-test promos and new launch drafts/admissions; failed/cancelled exclusions preserve the old cap semantics.

Other promo creators are observed but do not participate in this lock, so this is not a cross-path global one-campaign guarantee. It is not a per-recipient delivery reservation; root's existing promo reservation remains the sole push contact accounting.

The approval transition locks campaign -> existing launch advisory -> source product SHARE, then samples a fresh clock and checks the cap. The clock query is VOLATILE and materializes one `clock_timestamp()` after all relevant waits. Final provider start retains root's campaign -> attempt -> per-recipient cap/prefs/reservation order, then the new trigger takes product SHARE. It never locks a campaign/cap/receipt in the reverse direction.

Source eligibility is checked at draft save, canonical queue admission, initial sending preparation and each transition to `provider_started`. A source change refuses a new start and rolls back any cap retime in that transaction. Counter updates, settlement and signed late device receipts remain recordable after product revocation. Due-schedule queued promotion itself is bookkeeping; this trigger does not abort its batch for a product-specific source change. Actual send boundaries still fail closed.

## Exact dependencies and integration handoff

Agent05 allocates a new forward migration version; do not edit historical migrations.

1. Existing products, store_audit_log, user_roles and mcp_confirm_token_uses authorities.
2. Historical `supabase/migrations/20261102160000_product_launch_campaign_atomic_queue.sql`, including nonce `campaign_id`; SHA256 `0bb084c633f4c605f9925c4df6c02717051e15ee6da8073f83c8201922adff63`.
3. Root push-delivery receipt/canonical audience candidate and its existing reservation prerequisites.
4. Root push-campaign approval candidate.
5. This additive `mcp-push-producer-drafts.sql`, before activating push dispatch.
6. Deploy both updated domain handlers/helper with existing canonical approval handler. Keep `ILWIR_PUSH_RECEIPTS_V2_ENABLED` and the existing operator policy disabled until Agent05's integrated acceptance/activation.

Agent01 coordination: local bus `R10-AGENT04-PRODUCER-CLAIM.md` and issue #186 comment 7149286494. The existing central tool instructions/output contracts should describe draft save then explicit canonical approval; no new tool registration is needed. Existing `broadcast_preview`/`broadcast_result` envelopes remain.

Root owns actionable canonical error allowlist/UI mapping for `mcp_product_launch_cap_reached`, `mcp_product_launch_cap_unavailable`, `mcp_product_launch_source_changed`, `mcp_product_launch_source_invalid`, `mcp_product_launch_draft_immutable`. Source change requires a fresh product-launch plan; cap failures require review/waiting, never automatic confirmation. Direct producer failures are already mapped safely.

Recovery is forward-only: disable dispatch gates, retain evidence/guards, and repair or roll back application traffic to a draft-aware/refusing version. Do not restore the old direct-queue body, delete receipt/nonce/audit/admission evidence or loosen the global approval guard. Normal root/Agent05 integration updates shared HANDOFF/ledgers; this isolated child leaves those shared writers untouched.

## Validation receipts

### Focused Windows source checks

Final command:

```text
node node_modules/vitest/vitest.mjs run src/test/s019-marketing.test.ts src/test/admin-broadcast-product-launch.test.ts --maxWorkers=1 --minWorkers=1 --no-file-parallelism --reporter=default --reporter=json --outputFile=specs/omnicommerce-agent04-growth/evidence/r10-mcp-producers/focused-tests.json
```

Wrapper PID 41444, 512 MB NODE_OPTIONS, start `2026-11-25T01:27:24.710Z` (09:27:24 MYT), exit 0. **57/57 tests**, two files (25 marketing, 32 product-launch). These include real signing helper scope, legacy token refusal, unchanged read-only previews, exact next-tool handoff, actual audience parser/pagination, malformed/unknown receipts, audit rollback signaling, expired replay, cross-actor rejection, missing authority, canonical copy bounds and product source/money truth.

Scoped ESLint on the three owned TS handlers/helper and two test files passed; Prettier check passed. `git diff --check` passed. Shared frozen dependencies are a junction to the parent; no install or dependency change. Full TypeScript/full guard/build was not run in this child.

### Native PostgreSQL 17.6

Final run04: `2026-11-25T01:27:23.057859Z`–`01:27:24.326801Z`, exit 0. Actual historical product-launch RPC, actual canonical approval SQL and root's corrected receipt SQL were loaded with this candidate into an isolated localhost-only temporary cluster.

The negative control proves the original queue RPC fails under the canonical guard with no nonce/audit/campaign left behind. Positive/negative cases cover atomic audit and nonce-write rollback, replay, strict ACL/admin role, product source/price/currency revocation, canonical 80/240 payload allowlist, draft-only creation, explicit approval, delayed admission, failed-start cap rollback and late provider/device evidence.

Five independent-session waits were observed through `pg_stat_activity` plus `pg_blocking_pids` before releasing the first transaction: same nonce, two older-draft approvals, competing launch draft admission, product revocation, and a promo aging out between the waiter's statement start and product-lock release. This is contention evidence, not timing-only parallel promises.

Fixture limitations are explicit: old-draft timestamps are moved only inside the disposable fixture, with the immutable evidence trigger immediately restored and verified. Existing root recipient reservations are seeded as fixture inputs; actual root snapshot/claim/start/settle/tracking RPCs are exercised, but no provider/network send or complete production migration-history rehearsal is claimed. The cluster was stopped and removed; server log confirms shutdown.

Final native dependencies: receipt SQL `2cf8375101304ab14ba285263da881f60c8de5bded5e2e32bba7018b8b4429da` supplied by root for its final post-guard lease recheck; approval SQL `3e5936a94adee9c3fb15284a18d3c4720ee5d355b384fbf5cc038313c2003554`. This newer root receipt file was copied only into the disposable native source folder. The isolated Git worktree's frozen c543 receipt SQL `3151d458...` is not changed or included in this child diff. Earlier native run03 also passed against that base receipt dependency.

| Final owned artifact | SHA256 |
|---|---|
| mcp-push-producer-drafts.sql | `63ff659244b44a985bcf0a2e897e57eb0ba049fee1fce6ec055006377fdc8ce1` |
| native script | `a3a7e660939a5bfbc97762d98b62ae0698e2c5fa44be7443597781f870fa7823` |
| native schema fixture | `051fa37b354177ded88c6f2d53e3d2fd62dd2843180f732bc84e99a912958366` |
| native cases fixture | `0141fb22e8b1a7b35e93c9a52d049739ce71fd60826a42a20c7393a0751fd18b` |

Full source hashes, exact focused report and native log/receipt are under `evidence/r10-mcp-producers/`. Off-PC source/receipt folders: `/workspace/scratch/0100f94bc16e/agent04-producers` and `/workspace/scratch/0100f94bc16e/agent04-producers-native-04`.

## Completion vocabulary

DID: repaired both registered producer boundaries and implemented atomic draft/source/cap authority without relaxing canonical approval.

EVIDENCE: 57 focused tests, scoped lint/format, actual combined native runtime and five observed contention cases, exact hashes.

FAILED: no remaining failure in the final scoped checks. Initial investigation confirmed the old producer incompatibility as a negative control.

BLOCKED: production activation remains with Agent05; canonical error/UI and central guidance mapping remain the named root/Agent01 integration work.

NOT DONE: independent pinned review, combined full TypeScript/protected guard, migration allocation/application, deployed authenticated MCP/browser acceptance, provider/device delivery and wider 783/778 ledger acceptance. No production SQL, paid call, provider send, flag activation, remote push or deployment was performed.

NEXT: root independent review and normal integration; Agent01 refreshes existing domain guidance; Agent05 applies the exact ordered candidate only after the release gates and coordinates activation. Preserve all original 778 obligations.

## Skills table

| Skill | Invoked how | What it changed |
|---|---|---|
| WorkBuddy Database Schema Design & SQL Query Tuning Expert | Read full `C:/Users/joo/.claude/skills/wb-expert-database-schema-design-sql-query-tuning-expert/SKILL.md` | Incremental candidate, explicit grants/FKs, atomic nonce/audit receipt, serialized/fresh cap checks, native rollback/contention evidence and forward recovery plan; no invented query-performance claim. |
| WorkBuddy Security Engineer | Read full `C:/Users/joo/.claude/skills/wb-expert-security-engineer/SKILL.md` | Actor/tool/intent/source token scope, read-only recovery, old-token rejection, least privilege, immutable evidence, product revocation fencing and truthful unknown outcomes. |

Self-score: 9/10 for this bounded local implementation; release and independent acceptance remain open.
