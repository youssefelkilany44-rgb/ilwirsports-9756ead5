# R10 producer source-lock timing correction

Status: **FIXED LOCALLY; independent integrated review pending.** This follow-up corrects the P2 found in producer commit `b593ccef8aac79b4cc961d9b683c26a4fa425c28` (integrated by root as `a81b5a0752894310ba9eb6ecd92fce067518f23b`). It supersedes the original evidence document's provider-start lock-order description. The original receipts remain historical evidence, not proof of this correction.

## Defect and exact correction

The original attempt trigger acquired the source product SHARE lock during the transition to `provider_started`, after root's final lease and quiet-hour checks. A concurrent transaction could hold that unchanged product row until the claim expired or quiet hours began. The old sender then resumed and recorded a start using observations made before the wait.

The producer now supplies this private optional root hook:

```sql
public.omni_mcp_push_producer_source_allowed(p_campaign_id uuid) RETURNS boolean
```

It has `SECURITY DEFINER`, an empty search path, and no EXECUTE grant to PUBLIC, anon, authenticated or service_role. It returns false for an absent campaign. For an existing non-product campaign it returns true. For a product-launch receipt it compares the immutable creation payload (apart from the independently approved schedule), takes the exact product row FOR SHARE, and verifies the saved source snapshot. Existing `mcp_product_launch_source_changed` and `mcp_product_launch_draft_immutable` errors propagate. It writes no approval, cap, reservation, nonce, receipt, contact or attempt.

Root owns the corresponding private `push_producer_source_allowed(uuid)` wrapper and early call. If the optional receipt table is absent, the wrapper permits the unrelated core path. If the table exists but the exact hook is missing, it returns false; NULL/false results deny start, and source errors propagate. The call occurs after the campaign and attempt are locked and the initial claim is validated, before current registration/preferences/audience/approval reads and promotional cap/quiet checks.

The existing attempt trigger remains defense in depth. During canonical start, its same product SHARE lock is already held, so it introduces no new product wait after the final checks. Counter updates, settlement and signed device evidence continue to survive a later product revocation.

## Lock graph and integration dependency

Provider start is campaign -> attempt -> source product SHARE -> per-recipient promo advisory/reservation/preferences -> optional journey -> final lease check -> provider-start evidence. Draft creation remains nonce -> launch-cap advisory -> source product -> newly inserted campaign. Canonical approval remains campaign -> launch-cap advisory -> source product. The new hook never acquires a campaign, launch-cap or recipient-cap lock in the reverse direction.

Root also moves the promotional clock sample after its reservation FOR UPDATE and preferences FOR SHARE waits. The native regression separately tests that boundary. The existing journey uses a null-cart Agent02 quote; both the old quote and latest scope quote return before any cart product query. The latest scope-shape helper is a pure JSON structural check. That path therefore adds no product-lock acquisition after the promo lock in the inspected source.

This correction requires the root receipt SQL with SHA256 `e0096672b1945a96fb4defbeb7d57506a15a0623dac7ed4b5752ec0884383a62` and this producer SQL together before activation. Root owns that file; this child does not modify or commit it. Only the disposable native source directory carries the root-provided overlay. Agent05 must preserve the original dependency order (historical nonce/product-launch RPC, root receipts, canonical approval, additive producer candidate), assign a forward migration, and keep dispatch activation off until integrated acceptance. Installing only the producer hook does not repair an old sender that never calls it.

## Executed verification

The owned native harness loads the actual historical queue RPC, canonical approval functions, root receipt functions and producer SQL in an isolated localhost-only PostgreSQL17.6 cluster. No provider/network call, production migration or send occurs.

### Red: actual previous root source

`agent04-producers-native-p2-red`, `2026-11-25T01:46:49.741929Z`–`01:46:52.400239Z`, expected exit1. Producer SQL is the corrected hook candidate, but root receipt SQL is the previous `2cf8375101304ab14ba285263da881f60c8de5bded5e2e32bba7018b8b4429da`, which does not call the hook. The harness observed the independent product-row lock wait, confirmed the call began before lease expiry, released after expiry, and failed with:

```text
OBSERVED independent-session lock wait: start-lease
ERROR: Expected error push_claim_expired_before_provider, command succeeded
```

This is the reproduced defect, not a failed final candidate. Its script hash is recorded in the red receipt; the later preference-row case was added after this negative control.

### Green: exact combined correction

Final `agent04-producers-native-p2-green-02`, `2026-11-25T01:48:29.718779Z`–`01:48:38.449179Z`, exit0. Root receipt hash is exactly `e0096672...`, with the same producer SQL. All earlier audit/nonce rollback, replay, source/cap, canonical approval, provider-start revocation and late-evidence cases pass.

Nine independent-session waits are observed through `pg_stat_activity` and `pg_blocking_pids`: the existing nonce, delayed approval, draft cap, source revocation and cap-window cases, plus these four start cases:

| Wait | Boundary and assertion |
|---|---|
| Unchanged source product | The real selected claim's fixture lease expires during the wait. Final start raises `push_claim_expired_before_provider`; the claim, original reservation time, zero campaign starts and absence of provider-start evidence remain intact. |
| Unchanged source product | Custom quiet hours were fixed before approval/claim. The call starts before that real UTC boundary, waits past it and returns false with `promotional_policy_changed`; no start or reservation retime persists. |
| Unchanged preferences row | A holder takes that exact recipient's `profiles_private` row FOR UPDATE. Initial nonlocking preferences match the claim; the real promo FOR SHARE waits past the preconfigured quiet boundary. Start is refused with no provider evidence or reservation retime. |
| Unchanged source product, current lease | The lock is released within the valid window. One start succeeds and the same reservation is refreshed, preserving its original time in `initial_reserved_at`. |

An additional missing-hook case renames the private hook only inside the disposable fixture, proves the root wrapper refuses start without retiming the reservation, then restores its name. ACL checks prove service/anonymous/authenticated callers cannot invoke the private hook directly. The absent-campaign check is false.

Fixture limits remain explicit: existing recipient reservations are seeded as fixture inputs. Fresh synthetic recipients isolate each new wait case. Only the selected fixture lease duration and configured custom quiet boundary are shortened; actual production functions and clocks are unchanged. There is no paid/provider send. Each temporary cluster was stopped and removed; server logs record shutdown.

### Source checks and scope

`bash -n` passed for the changed native harness. The three TypeScript producer/helper files and focused suites are unchanged from `b593ccef`; its previously executed57/57 focused tests and scoped ESLint/Prettier remain baseline evidence, not a newly executed test claim. No additional Windows worker, full TypeScript, protected full guard, build, dependency install, remote push or deployment was run for this SQL correction. Git diff checks and a normal isolated commit are recorded in the handoff.

| Owned artifact | SHA256 |
|---|---|
| `mcp-push-producer-drafts.sql` | `5c516ac474d1fd6575897f6c4472ce77813030f39c06db43126c64be77e48131` |
| `test-omnicommerce-mcp-push-producers-native-pg.sh` | `c2edb068f153e23e23992d2ae68dcf12a1612d2793036fdc4858c56784719ac7` |
| `omnicommerce-mcp-push-producer-cases.sql` | `4d743bc92825deecef03748b9d16dfae90a5a516090eadb8ffac644c02c8a1d8` |
| Final native log | `c2229a3e16956895435601158b82d13fb2f08b434462827b66058a68f2d17de0` |

Exact red/green receipts, logs, cluster-stop receipts and the source manifest are under `evidence/r10-mcp-producers-p2/`.

## Handoff

DID: added the private producer source hook, preserved existing defense/audit/cap behavior, and reproduced then corrected the post-check product wait.

EVIDENCE: exact previous-root negative control, exact corrected-root native pass, nine observed waits, independent preference-row quiet regression, positive start and missing-hook cases, ACL checks and source hashes.

FAILED: the deliberately retained old-root negative control fails as expected. No final native case remains failing.

BLOCKED / NOT DONE: independent review of the combined root+producer pins, integrated full guard, migration allocation/application, deployment, activation and authenticated provider/device acceptance. The child does not claim any of those release gates.

NEXT: root integrates the correction with its exact wrapper/call SQL, then requests the reviewer to close the P2 against that combined source. Agent05 retains release ownership. Original783 ledger records and778 obligations are unchanged.

| Skill | Actual use |
|---|---|
| WorkBuddy Database Schema Design & SQL Query Tuning Expert | Previously read in this task; applied transaction lock ordering, private authority, actual independent-session waits and rollback evidence. |
| WorkBuddy Security Engineer | Previously read in this task; retained least privilege, fail-closed missing dependency behavior, exact source binding and late-evidence preservation. |

Self-score:9/10 for the bounded local correction; independent and release acceptance remain open.
