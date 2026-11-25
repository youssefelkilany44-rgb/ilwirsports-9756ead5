# Paired product-source provider-start fence

This integrates the final producer P2 correction with the existing root push authority. Producer child fix eb27c302179964ef1087c1ad50cf5d176bde34df is paired with this root receipt SQL correction. Earlier producer a81b5a075 had an independently confirmed P2: its BEFORE UPDATE trigger could wait on an unchanged product after root had already checked the attempt lease and promotional time window.

## Complete correction

Root start locks its campaign and attempt, then calls the private optional product source hook BEFORE current registration, preferences, audience, approval and promotional time/cap checks. The producer hook binds the immutable launch receipt/payload and locks/revalidates the current product. Its existing start trigger remains as a second defense and rereads the same already-held product row. The hook has no nonce, cap, admission or contact mutation. Both helpers are revoked from caller roles and run through the root definer.

If the producer receipt table is not installed, unrelated existing installations keep their original path. Once that table exists, an absent exact hook or a false/null result refuses the start; source authority exceptions abort the transaction. The matching producer and root SQL must therefore be integrated as a compatible pair. The producer trigger and draft-only approval guard are retained.

The root promotional clock is also sampled AFTER its reservation FOR UPDATE and preference FOR SHARE waits. Final device lease expiry still raises and rolls back the entire transaction, including any reservation retime and linked journey receipt. Existing cancellation, uncertainty, token binding and role checks are preserved. Lock order is campaign -> attempt -> product SHARE -> per-account promotional/reservation/preferences -> optional journey. The product source helper never takes a campaign, cap or nonce lock.

## Real regression evidence

- The new observed product-lock test fails on old root SQL2cf83751 even with the new producer helper installed: the unused helper does not fix the old trigger order, and a start succeeds after actual claim expiry. The red receipt is preserved in this directory by the producer package.
- Exact paired SQL passes the full producer native fixture on PostgreSQL17.6, finished2026-11-25 09:48:38 MYT. Nine real independent-session waits are observed, including product waits across actual attempt expiry and a configured quiet-hour boundary, a still-current positive start, and a separate unchanged preference-row wait across quiet hours. Missing-hook state fails closed. Each denied start retains zero provider-start evidence and no forbidden reservation retime. Prior nonce, audit, source-change, cap/admission, replay and late-settlement cases remain.
- Root native receipt fixture and actual combined approval/delivery chain both passed separately against the exact new root SQL. Their source/binary/log hashes, exit0 and timestamps are retained in root-core-* and root-integrated-*.
- Current-authority journey compatibility is tested separately by the journey-authority package against unchanged journeySQLa5f08a77 and this exact root source; its receipt must accompany release.
- No TypeScript production or test source changes occur in this root patch. Prior actual worker18/18 and producer57/57 receipts remain unchanged-source evidence; they were not rerun or represented as a new run. This is fixture evidence, not real provider/device or production acceptance.

## Exact compatible candidates

| Source | SHA-256 |
| --- | --- |
| push-delivery-receipts.sql | e0096672b1945a96fb4defbeb7d57506a15a0623dac7ed4b5752ec0884383a62 |
| mcp-push-producer-drafts.sql | 5c516ac474d1fd6575897f6c4472ce77813030f39c06db43126c64be77e48131 |
| push-campaign-approval.sql, unchanged | 3e5936a94adee9c3fb15284a18d3c4720ee5d355b384fbf5cc038313c2003554 |
| producer native runner | c2edb068f153e23e23992d2ae68dcf12a1612d2793036fdc4858c56784719ac7 |

These candidate hashes supersede the earlier root/producer hashes. No production migration has been edited or applied. Agent05 must allocate a forward compatible sequence, inspect existing target/source/worker state, apply/read back exact paired bytes with existing gates off, and synchronize source rollout. The existing explicit canonical approval, runtime and database activation gates remain. No extra application, provider transport, schedule or activation is introduced. Actual independent review of this paired pin, full repository guard, remote branch verification, off-machine build and Agent05 production/live acceptance remain separate gates.
