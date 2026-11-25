# Agent01: join-lock receipts and request correlation

## Scope and behavior

This following slice builds on the guarded feature delivery at b40c63eb06ecd5aca7862ecc8025a40fe63cc031 (draft PR194). It is authored and tested in the separate native QA worktree based on 2e2fd91c718586214c858ecb061e60cbadf4ec56. The final continuation commit, regeneration and full protected guard are separate integration gates.

The canonical hostSetJoinLock service now requires a boolean command and verified boolean current state. A real change uses the existing session identity, guarded host and previous state as update predicates. It requires an explicit-null error and the returned id, host_id and joins_locked row to match before starting existing chat, history, notification or audit effects. An acknowledged zero-row result is a conflict; ambiguous acknowledgement remains unverified. No-op and preview behavior, host/admin authority and actual actor attribution are preserved.

The MCP adapter declares and validates a concrete join_lock result. Applied results identify receipt_basis=affected_session_row and side_effects=not_verified. Existing supporting effects do not provide durable delivery receipts; their attempt is not represented as verified delivery. No session eligibility, attendance, refund or waitlist business rule is changed. This slice adds no SQL.

One server-generated UUID is now scoped to each application request through the existing AsyncLocalStorage context, even without a waitUntil receiver. Merchant helper responses and fixed HTTP-failure diagnostics use that UUID. The tool wrapper captures it before asynchronous provider work and passes it to existing telemetry-persistence paths. Fixed persistence-failure diagnostics include only a validated UUID, never raw errors, identity, tokens, request payloads or database rows. Out-of-context fallback behavior remains.

Response streams, OAuth challenges, business receipts, telemetry database rows and continuation semantics are preserved. This bridge adds no database request-id column, success log, credential refresh or reconnect behavior. It applies to merchant helper responses; it does not claim coverage of every SSR or preflight response.

## Verification and retained failures

| Gate | Actual result |
| --- | --- |
| Join-lock and related canonical host/session suites | 216/216 passed across five files |
| Existing session-core SQL contract verifier | 39 assertions passed; not a production migration receipt |
| Initial correlation regression batch | 136/139 passed; two new tests inspected persistence before draining the response stream, and scoped manifest parity was stale |
| Corrected actual SDK correlation suite | 9/9 passed, retaining overlapping/out-of-order requests, timeout/late completion, caller-ID rejection, body/header/log identity and privacy assertions |
| Scoped transport after official SDK extraction | 16/16 passed |
| Generated manifest after inventory/D9 refresh | 5/5 passed; inventory and D9 checks both passed |
| Lint | New files and small adapter pass full ESLint; changed legacy lines have zero findings, with inherited debt unchanged or reduced |
| Independent final source review | All nine final source/test hashes independently read and matched; no blocking source finding |
| Combined continuation TypeScript/full guard | Pending on the eventual exact combined commit |

All native tests used the existing frozen dependencies and bounded workers. Validation was serialized under the shared atomic lease; no local production build ran. The two correlation fixture corrections wait for the actual SSE response body and assert the exact insert counts; no sleep or weakened assertion was introduced. Earlier failed logs remain evidence.

QA-only generated evidence reports 236 tools, 66 declared outputs, 189 static guard observations and zero problems. That QA checkout predates the delivered operations registration and is not the current continuation inventory. The final continuation must run the official extractor, inventory and D9 generators against its combined source. Generated QA files are preserved separately, not copied over newer owner registrations.

Receipt filenames: agent01-request-correlation-serialized-receipt-03.json (retained affected failure), agent01-request-correlation-serialized-receipt-04.json (generated consistency pass), agent01-join-lock-correlation-lint.json. A wrapper clone initially retained receipt03's filename; the prior exact object was restored from unchanged append-only lease history, successful04 was saved separately, and agent01-receipt-filename-recovery-20261125.json documents the recovery. Stage logs were never overwritten.

## Acceptance and owner handoff

Agent05 retains integration, protected main and publication. Re-run the required review and full guard on the exact combined candidate, then verify deployed signed invocation, denied ownership, affected-row receipt handling and Cloudflare request-context isolation. The existing full b40 guard does not certify these later changes.

The source review and local signed tests do not establish live connector refresh, revocation, restart, deployment-change recovery, PC-off behavior or continuous availability. The working connection and bounded hourly soak remain unchanged. Real 24/72-hour elapsed acceptance and canonical payment/media dependencies remain open. A missing database trace or log is not enough to classify a connector or handler failure.

Cloudflare's primary AsyncLocalStorage documentation describes the runtime API and custom-thenable limitation: https://developers.cloudflare.com/workers/runtime-apis/nodejs/asynclocalstorage/. Capturing the UUID before provider thenables avoids relying on a later lookup. Production Worker acceptance still requires deployed evidence.
