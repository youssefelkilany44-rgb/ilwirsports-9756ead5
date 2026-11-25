# Agent01 combined follow-up: verified source and generated contracts

## Combined source

Source commit 8ccf59b4064f5aa77b6e4c2daff19557be0b7e32 combines four independently reviewed checkpoints onto the previously guarded/pushed b40 delivery:

| Area | Continuation commit | Source evidence |
| --- | --- | --- |
| Host join-lock receipts and request correlation | 9146ba161da8512c58c7b14493376ef2dbf335ba | Nine exact source/test files independently verified |
| Complete session reads and bound role evidence | 074980971fee026d28b2475d9df42f1d23a0662a | Session/role portion of the independently verified 21-file package |
| Provider revocation and connection outcomes | 432ea3fb0216f8fe2ea53f36d518db03eef57844 | Revocation portion of that same 21-file package |
| Buyer initialized notifications | 8ccf59b4064f5aa77b6e4c2daff19557be0b7e32 | Two exact source/test files independently verified |

All HANDOFF append histories were preserved during normal cherry-picks. There are no new dependencies, OAuth settings, business-service authority changes or SQL migrations in this follow-up. The earlier host/admin forward migration remains an Agent05 release dependency.

## Current inventory

The installed official MCP extractor and repository generators ran against the actual combined source. Inventory and D9 consistency checks pass.

| Metric | Current generated value |
| --- | ---: |
| Registered merchant tools | 237 |
| Declared output schemas | 69 |
| Output schemas still undeclared | 168 |
| Tools with at least one direct source guard-evidence entry | 188 |
| Individual direct guard-evidence entries | 240 |
| Orphan handlers/inventory problems | 0 |

The three newly declared outputs are host_set_join_lock, get_session_article and get_session_review_link. The earlier b40 snapshot had 66 outputs, 190 tools with direct guard evidence and 246 individual entries. Some earlier prose called the 190 value observations; it was a count of tools, not individual observations.

The direct-evidence count fell because the two session adapters delegate to their reviewed common authorization/read helper, which this direct-source inventory does not traverse. Actual guard/SDK tests retain host, participant, staff, malformed-evidence and denied-caller controls. No static metric establishes operation authorization or live acceptance, and no generated JSON was edited manually to imply it.

The 13 buyer UCP and two browser WebMCP tools are separate surfaces outside this merchant tally. The notification fix changes none of their tool counts. Wider buyer catalog and browser contract work is excluded from this candidate.

## Combined verification

After regeneration, all 169 checks passed across 11 suites on this combined source: native resources/prompts, scoped transport, actual SDK transport, full registry, generated manifest, registry policy, request correlation, canonical host join-lock, connection diagnostics, store schema and domain validation. These include negative credentials/permission cases; expected rejection diagnostics in the log are not failed tests.

Receipt: agent01-combined-serialized-receipt-01.json. It binds 44 source/test/generated file hashes, unchanged source HEAD and all generator/check/test exit codes. Tests used one worker and the exclusive shared validation lease. The individual reports retain earlier failures, corrections and other focused evidence; counts overlap and are not a whole-app acceptance total.

This metadata checkpoint itself still needs the required exact review/full protected guard before normal push. A previous passing guard on b40 does not certify this commit. No local production build, live connection revocation, payment, main promotion, migration or publication was performed.

## Release and continuing work

Draft PR194 remains the delivery channel. Agent05 owns integrated review, production SQL, off-machine build and release acceptance. The Cloudflare Workers check on b40 failed immediately with no diagnostic text; that external failure remains a release blocker until diagnosed and corrected.

Canonical payment-owner repairs, media-slot completeness/source/SQL, broader app staff-guard correction, full output coverage, buyer/browser remaining contracts and real OAuth lifecycle/elapsed soak acceptance remain open. The canonical 783-row ledger must retain every obligation and resolve historical task-number append collisions without deleting rows.

## Server module-boundary correction

The first exact guard attempt on ad5d05ca8978fd85cb0184fe4aeda3cebde71918 stopped in review-diff with R2-node-builtin-in-client at src/server.ts. No full compiler ran in that attempt. Its failure receipt and log are retained.

The correction removes the redundant node:crypto import and explicit diagnostic ID from the entry file. It calls the existing two-argument runWithRequestContext, whose unchanged server-only implementation synchronously generates a fresh UUID before entering the handler. Identity origin, isolation, waitUntil binding and request timing remain unchanged. Independent exact source review cleared the single-file delta, and the actual worker-context/correlation suites passed 18/18. No rule, hook, assertion or guard was bypassed. The corrected clean commit requires a fresh full guard.
