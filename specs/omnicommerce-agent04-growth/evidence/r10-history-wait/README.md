# Authenticated inbox history wait regression — R10

## Candidate and ownership

The fixture package is based on `0d5aa369ac6d15e5bafba8e19860ccc7e4846f90` in `feat/omnicommerce-04-history-regression-r10`. It changes only the two producer fixture files, two journey fixture files, this evidence, and the branch handoff. The parent remains the sole writer of the runtime receipt SQL.

This child commit is **not a standalone runtime fix**: its unchanged `push-delivery-receipts.sql` is the deliberately failing baseline. Integrate these fixtures together with the parent's reviewed correction. No production database, migration runner, provider, customer, schedule, or deployment was touched.

| Native input | Exact SHA256 of `specs/omnicommerce-agent04-growth/push-delivery-receipts.sql` |
|---|---|
| Frozen baseline used for both negative controls | `e0096672b1945a96fb4defbeb7d57506a15a0623dac7ed4b5752ec0884383a62` |
| Parent correction used only in a separate green assembly | `24ebab849d686290e489a8143c7af47f87728a3f95850eedfe2b3abfac22bc02` |

The correction acquires the exact notification-history row before the source, recipient, promotional, linked-journey and final lease checks. Its campaign/user/version binding is parent-owned. The fixture package does not contain or edit that SQL correction.

## Actual concurrency and expected behavior

Each new blocker is a real independent PostgreSQL backend running an authorized inbox `opened_at` or `clicked_at` update under `SET LOCAL ROLE authenticated`, with actual JWT role/sub, the installed RLS policy and column-level update grants. The test verifies one row changed and records the actual mutation role. It retains that transaction's row lock while the other backend calls the real `start_push_delivery` function.

The harness requires `pg_stat_activity.wait_event_type = 'Lock'` and the exact owner's PID in `pg_blocking_pids(waiter.pid)` before release. For real lease and quiet boundaries it verifies the call began before the boundary and releases after it. This is observed row contention, not an elapsed-time-only concurrency claim.

| Case | Frozen baseline observation | Corrected observation |
|---|---|---|
| Producer history wait crosses claim lease | Incorrectly returns true; attempt/history become provider_started; counter becomes 1; cap retimed | Exact `P0001 / push_claim_expired_before_provider`; exception subtransaction rolls back; attempt/history remain claimed; counter stays 0; original reservation unchanged |
| Producer history wait crosses quiet hours | Incorrectly returns true; provider/count/cap mutated | Returns false; attempt skipped with `promotional_policy_changed`; no provider/count/cap retime; inbox click preserved |
| Producer history wait remains valid | Returns true | Returns true; one provider start; existing cap retimed while original timestamp retained; inbox action preserved |
| Linked journey history wait crosses quiet hours | Incorrectly returns true after the original ten clock cases pass | Refuses start; journey provider timestamp and root counters remain absent; cap unchanged |
| Linked journey history wait crosses root claim lease | Baseline run stops at its earlier quiet failure; no claim this later baseline case executed | Exact lease exception rolls back the linked stage to awaiting_push, keeps root attempt claimed, and leaves cap untouched |
| Linked journey valid history wait | Baseline run stops at its earlier quiet failure | Starts once with the post-wait journey clock timestamp and original reservation provenance |

The producer snapshots all three outcomes before asserting, so both old-code timing defects and the valid control remain visible in its red log. The journey runner intentionally fails immediately on its first incorrect history result. Its later new cases are evidenced by the green run only.

Neither an opened/clicked inbox field nor a provider-start return is treated as device delivery. New assertions require `push_received_at` to remain null.

## Native executions and provenance

All runs use the already-installed PostgreSQL **17.6** binary in a fresh owned localhost-only disposable cluster; no dependencies were installed. The executor pins the binary hash, source envelope, port, timestamps, exit code and native-log hash in each unmodified receipt. The clusters were stopped by the executor's cleanup. All fixture identities, devices, emails, campaign IDs and provider strings are synthetic.

| Evidence folder | Exit | Scope actually observed |
|---|---:|---|
| `producer-red` | 3, expected | All 12 independent-session waits observed; final assertion fails on old lease behavior after recording both incorrect starts |
| `journey-red` | 1, expected | Original 10 clock boundaries pass; first new authenticated history quiet case fails; remaining two new cases not executed |
| `producer-green` | 0 | Full producer suite; all 12 observed independent-session waits, including 3 authenticated history cases |
| `journey-green` | 0 | Full journey suite; all 13 observed clock boundaries, including 3 authenticated history cases, plus original independent-session start and source-revocation fences |
| `core-green` | 0 | Parent-provided actual receipt-core suite; atomic receipts, replay, concurrency, ACL, rollback, registration CAS and truthful aggregates |
| `integrated-green` | 0 | Parent-provided actual approval/audience/receipt chain; authority, immutable selected registration, revocation, cancellation/uncertainty, lease recovery and replay |

Every `native-output.txt` contains the exact bytes of the original `native.log`; the filename avoids the repository’s generic log ignore rule. The two parent-provided green results were copied byte-for-byte from `agent04-push-history-core` and `agent04-push-history-integrated`, and their log hashes and exact `24ebab...` runtime dependency were verified. They were not rerun. Their original source roots are recorded in the receipts; they are separate suites, not a claim that the producer and journey harnesses were loaded into one database.

`source-manifest.json` pins all four changed fixture files and the full assembled input, including the actual old product-launch migration that is outside the executor's generic source-envelope glob. `baseline-source-provenance.json` retains the initial exact source export. The four final fixture bytes are identical between red and green: only the parent runtime SQL dependency changes.

Reproduction with the existing off-PC runner (from the shared scratch root):

```sh
python3 r10_pg17_fixture_runner.py --root agent04-history-regression --script scripts/test-omnicommerce-mcp-push-producers-native-pg.sh --output <fresh-producer-red-directory>
python3 r10_pg17_fixture_runner.py --root agent04-history-regression --script scripts/test-omnicommerce-free-journey-native-pg.sh --output <fresh-journey-red-directory>
python3 r10_pg17_fixture_runner.py --root agent04-history-regression-green --script scripts/test-omnicommerce-mcp-push-producers-native-pg.sh --output <fresh-producer-green-directory>
python3 r10_pg17_fixture_runner.py --root agent04-history-regression-green --script scripts/test-omnicommerce-free-journey-native-pg.sh --output <fresh-journey-green-directory>
```

The `-green` root is a separate exact source assembly with only the pinned parent runtime overlay. The source repository and baseline assembly remain unchanged at `e009...` for that runtime file. This workflow is disposable native QA, not production migration instructions.

## Review and release limits

Independent source review of the parent's assembled runtime-plus-fixture commit is still required. A passing native suite or the lightweight repository diff scanner is not an independent review. This package does not establish target-database migration compatibility, production contention behavior, provider acceptance, device delivery, browser acceptance, remote CI, main promotion, source import or Lovable publication. Agent05 retains all production migration/activation/release ownership.

The journey-only disposable clock and shortened fixture claim leases are explicit controls; production clock functions are unchanged. New history quiet cases cross both the real promotional clock and the journey clock, avoiding a false pass from advancing only one authority. The valid linked case proves a fresh post-wait stage timestamp.

| Skill | Actual use in this resumed assignment | Effect |
|---|---|---|
| WorkBuddy (`C:/Users/joo/.claude/skills/wb-workbuddy/SKILL.md`) | Loaded actual skill and specialist catalog before this regression task | Selected the installed database specialist; preserved file ownership and bounded native work |
| Database schema design and SQL query tuning specialist | Loaded installed `wb-expert-database-schema-design-sql-query-tuning-expert/SKILL.md` | Required real independent-session lock evidence, exact authority SQL and honest production limits |

Next: the parent combines this exact fixture commit with the pinned `24ebab...` runtime edit, obtains independent review of that candidate, and retains the production and live-acceptance gates.
