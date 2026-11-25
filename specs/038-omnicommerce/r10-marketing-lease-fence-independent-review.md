# R10 marketing provider-start lease fence — independent source review

Date: 2026-11-25 UTC  
Reviewer: /root/r10_independent_review  
Verdict: **APPROVED for the exact corrected source delta.**  
New P0/P1/P2 findings: **none**.

## Exact identity

- Worktree: `D:/app/ilwir-omnicommerce-marketing-fence`.
- Branch: `fix/omnicommerce-marketing-lease-fence`.
- Base: `3ee8b7dc54f60e25398fdfaa6a658f3935d98c2a`.
- Candidate: `1c7b45e4d4f6d6eacd4bfa13de38ea16587fcdd5`.
- Final independent Git readback confirmed that exact HEAD and parent, with no output from `git status --short`.
- Complete changed scope: seven files, 866 insertions and seven deletions. The executable correction changes one function in the allocated SQL and its candidate twin, plus the native harness; the other changes are HANDOFF and evidence.

This is source approval of the stated delta. It is not approval to publish, apply SQL, activate marketing, send a provider request or bypass any guard.

## DID

Read the complete changed diff, all 482 lines of the allocated marketing migration, the full native marketing harness, the complete new evidence document, the 549-line native JSON receipt and the 176-line selected native log. Independently verified that the candidate twin is identical after removal of exactly one allocated-migration statement-timeout line.

Read the unchanged claim, validation, settlement and cancellation paths together with the actual TypeScript worker. Also inspected the separate native observer scripts and their runner source, including loopback connection routing, role modeling, observed lock predicates and the exact-body restoration.

Read the actual worktree AGENTS instructions and checked for nested AGENTS files. The only nested match is the unrelated session-review directory, providing a positive search control. No extra applicable nested instructions were present.

## Source findings and rationale

### The expired-after-wait defect is closed

The original validator admitted a lease before potentially blocking on consent and auth-row locks, then unconditionally recorded a provider start. A consent wait could cross the deadline after the earlier check.

The corrected validator retains the campaign and approval row locks, exact token/recipient binding, unused-start check, consent/address checks, suppression checks, role check and policy gate. It then:

1. Rechecks the actual clock after both potentially blocking reads.
2. Materializes a fresh timestamp for the final write.
3. Uses that same timestamp for the recorded start, strict lease-expiry comparison and the MYT daytime bounds.
4. Conditions the write on the exact campaign, lease token and recipient, with `send_started_at IS NULL`.
5. Returns the update's `FOUND` result instead of returning unconditional true.

No lease is extended. No existing lock or authority check is removed. Null or mismatched identifiers still fail the existing predicates. The final update affects the locked approval row, whose campaign ID is a primary key.

PostgreSQL 17 documents that `clock_timestamp()` changes within a statement, `MATERIALIZED` forces separate CTE calculation, and UPDATE sets `FOUND` from the affected-row result. Those semantics support the single-time admission/write analysis above: [current time](https://www.postgresql.org/docs/17/functions-datetime.html), [CTE materialization](https://www.postgresql.org/docs/17/queries-with.html), [PL/pgSQL result status](https://www.postgresql.org/docs/17/plpgsql-statements.html).

### Quiet hours, caps and single-use behavior remain conservative

The final write requires a timestamp at or after 08:00 and strictly before 22:00 in Asia/Kuala_Lumpur. Rechecking at the write closes a quiet-window crossing after an earlier successful check.

The correction does not change the shared promotional advisory lock, eligibility/history checks, reservation insertion, cursor advancement or rolling cap. The reservation remains consumed if a lease expires before sending; the correction does not reclaim capacity or make that recipient eligible for retry.

The approval row remains locked while validation executes, and a recorded start cannot pass the unused-start predicate again. The changed function does not change provider receipt classification, cancellation or the rule that a potentially started send is ambiguous rather than eligible for automatic resend.

### Caller and recovery remain fail-closed

In `src/lib/email/marketing-campaign-worker.server.ts`, the concrete begin adapter accepts only `r.data === true`; RPC errors throw. The worker calls transport only after begin succeeds. A false validation result therefore cannot call the provider.

If validation returns false after expiry, the worker's attempted skipped settlement can itself be rejected as lease-lost. That propagates as unresolved work rather than a successful receipt or immediate retry. The next existing claim reconciliation records `reservation_expired_before_send`, increments failed rather than ambiguous, clears the expired lease and retains the advanced recipient cursor and promotional reservation.

If a validation response is uncertain after the database actually recorded a start, the unchanged settlement guard refuses a pre-send failed/skipped classification. Existing expiry reconciliation then treats the start as ambiguous and does not resend.

The SQL timestamp is the database admission/start marker. This review does not claim that an external provider receives a request before the lease's wall-clock deadline; network work remains outside the database, and no provider was exercised in the native fixtures.

## EVIDENCE

### Independently checked source identity

All ten source-manifest entries matched both the clean Windows candidate files and the local native test bundle by SHA-256; their recorded byte lengths also matched the local bundle.

| Artifact | Verified SHA-256 |
| --- | --- |
| Allocated 20261124224300 SQL | `503a2a158f4b2b84cc9a1f7a3d0c014aca4117d948db0d93cd5d08e68476b3bb` |
| A04 SQL twin | `2aa820a881c7b357e9593a779f70ad41dc524de99c685496f4a3ce83ea3673f6` |
| Committed marketing native harness | `58f613c25a62a64b89ab5496ef6c55d2f8943ba981c26a6838fcdc42c5d523c7` |
| Corrected validator body | `7d38e515d6926dfa8759a9b016e49fad61dc8d2cd0f2eb88e4b17dc8f9d16ad1` |
| Committed/native JSON receipt | `52b2b0953fa3e53c7dfcd1af5353e8df723cfb7fcbb369bb13c4ae6a4e546cad` |

The allocated file contains exactly one `SET LOCAL statement_timeout='30s';` line. Removing it makes the entire SQL text identical to the twin.

The native receipt's `source_commit` denotes the baseline checkout, as its explicit identity note explains. The corrected executed contents are pinned by hashes. The independent final-tree/hash checks above bind those contents to the actual candidate commit.

### Native regression and observer evidence

The saved native execution is attributable to the native test runner, not this reviewer.

- The new permanent regression fails against the original SQL: marketing exit 1, diagnostic `test t = f`; wishlist exit 0.
- With corrected SQL, marketing and wishlist both exit 0. The marketing regression observes the validator blocked by the named consent holder, waits until the actual lease deadline has passed, releases the holder, requires false with NULL start, and verifies failed=1, ambiguous=0 and `reservation_expired_before_send`.
- The separate observer restores the exact function body before the expiry race. Its saved result has one observed consent lock wait, validation=false and NULL start. The native original/restored body files are byte-identical and equal the candidate SQL body plus the one psql output newline.
- The separate marketing concurrency probe observes two claimers blocked on the real shared advisory key before release, then one ready, one skipped, one reservation and one queued delivery.
- The wishlist overlap probe holds the first claim transaction open, checks NOWAIT SQLSTATE 55P03 on the held event, receives idle from the competing claimant and commits exactly one leased event.
- All seven referenced native log files matched their recorded byte lengths and SHA-256 values. The complete committed receipt also matched its local native copy.

The permanent harness substitutes daytime policy expressions inside its disposable functions while retaining real lease clocks. The separate exact-body proof ran during actual daytime and did not substitute the validator body. These receipts are not a separate observed 22:00 boundary-crossing test. The quiet-hour correction is supported here by direct source review, with the fixture limitations preserved.

The runner explicitly creates an isolated loopback PostgreSQL cluster and verifies version 17.6 plus the real pgcrypto 1.3 SHA-256 probe. Its stronger observer models service_role BYPASSRLS and sandbox_exec SELECT/INSERT default grants. This supports the stated fixture claims, not complete production-role equivalence or blanket denial for every privileged database role.

### Unapplied-candidate and guard evidence

Read the saved root receipt `R10-marketing-wishlist-unapplied-20261125-0917.json`: checked at `2026-11-25T01:17:46.367955+00:00`, with empty candidate history and marketing policy, validator and wishlist policy all absent. This is root-observed target evidence; this reviewer made no production query.

The exact-base automated R11 finding is preserved and explicitly unsuppressed in the committed evidence. The target-absence receipt supports treating this as a correction to an allocated, unapplied candidate. Source approval does not override the normal guard, authorize suppression or permit edits to an applied migration.

## FAILED

No new P0/P1/P2 source findings. The intentional original-SQL red failure is preserved as regression evidence. The R11 automated review result remains an acknowledged separate gate result, not silently converted into a pass.

## BLOCKED

Source publication and production apply remain held under root's existing remote-write restriction. No provider or activation authorization follows from this receipt.

The rollout still requires separately established old-worker/in-flight quiescence or controlled pause/drain. An OFF new policy does not control an old consumer; the evidence correctly retains that distinction. Source-first deployment with flags OFF, exact target/catalog/ACL review, an approved lock/recovery envelope and target readback remain separate responsibilities. The privileged sandbox_exec exception remains distinct from app-role ACL boundaries.

## NOT DONE

No implementation or ledger edits; no test execution, TypeScript, builds, SQL execution, provider calls, remote Git writes, deployment, app/browser acceptance or activation. No approval bypass was attempted. The only review write is this unique local receipt.

This is a focused review of the exact lease-fence correction and its relevant surrounding contract; it is not a new exhaustive approval of every unchanged marketing/wishlist migration or all legacy consumers.

## NEXT

Root should retain this exact source pin and verified hashes for integration and subsequent normal gates. Reconcile any later source change through a fresh exact-delta review. Do not use native fixture success as production apply, provider-delivery or old-worker-drain proof.

## SKILLS TABLE

| Skill / instruction | Invoked how | What it changed |
| --- | --- | --- |
| Actual installed wb-workbuddy catalog | Previously loaded the actual `C:/Users/joo/.claude/skills/wb-workbuddy/SKILL.md` | Selected installed expert capabilities rather than relying on a name. |
| wb-expert-code-review-expert and complete persona | Previously loaded actual installed skill and full `D:/workbuddy-skill-store/experts/code-review-expert/agents/code-review-expert.md` | Exact-delta independent review, complete changed-file reading, prioritized findings and explicit scope. |
| Repository security-review and postgres-patterns | Previously loaded complete actual skill files | Checked authority, SQL locking, single-use admission, caps, uncertain outcome recovery and privilege boundaries. |
| Actual ECC database-reviewer persona | Previously loaded complete `C:/Users/joo/ecc/agents/database-reviewer.md` | Required native/target evidence separation and reviewed migration/ACL implications. |
| Applicable worktree AGENTS | Read current actual file and nested-file inventory | Preserved ownership, no local heavy execution and mandatory evidence/limitations reporting. |

Self-score: **9/10** for this source review. All changed source/test/evidence was inspected and receipt identity was independently checked; execution and production acceptance remain with their assigned owners.
