# Agent01 payment, roster and connection evidence — 25 November 2026

## Delivery boundary

This package extends the recovered order/report and native-guidance checkpoints. It is source implementation with focused runtime and independent source review evidence. Pushing, integration, production SQL application, deployment and live acceptance are separate gates. Agent05 retains production release and migration ownership. No real charge, payout, webhook replay, campaign, consent revocation or production SQL operation was performed for these tests.

The original 778 obligations remain open where their acceptance is incomplete. Later owner UI/performance/analytics/article/FCM extensions remain part of the shared program. A schema count or a successful test batch does not close those requirements.

## Payment action contracts

The actual registered `admin_payments_action` now declares and validates a required `payment_action` success envelope. It supports manual approval and competition fulfilment recovery through their existing canonical services. Other enum values remain parse-compatible but fail closed before creating a privileged client, issuing/redeeming confirmation or calling a business mutation.

Manual approval reads and validates the bound payment and order, including record identities, owners, positive matching amount/currency, eligible canonical states, manual rail and existing receipt reference. It reuses `assertManualPaymentApproval`. The signed confirmation binds the actor, action, target, normalized reason/notes and business facts. Payer names are masked and do not bind money approval.

A returned `ok: true` alone is insufficient. The adapter requires the exact canonical acknowledgment, then reads the same financial identities again and verifies payment `succeeded` plus order `paid`. This receipt confirms current bound application records; it explicitly says that the tool did not perform a bank transfer. It does not claim every downstream fulfilment or notification completed.

The existing recovery service retains its own confirmation namespace, audit and atomic fulfilment authority. The adapter validates its preview/completion, requested order identity and mutually exclusive fulfilled/skipped receipt. An untyped exception after a confirmed invocation cannot prove that nothing happened, even if its text resembles an expired-token or capacity error. It therefore produces an unverified outcome with reconciliation guidance instead of a guessed retry classification.

### Canonical dependencies for Agent02

| MCP action held closed | Observed shared-service defect | Required owner repair |
| --- | --- | --- |
| `reject_manual` | Existing rejection writes failed/pending states without guarded current manual/terminal state and ignores write errors before notifications/success. | Guarded linked transition with reliable receipt; notifications only after verified effect. |
| `mark_payout` | Existing paid/failed updates can rewrite terminal records; zero-row failure writes can report success. | Terminal-safe/CAS transition and reliable affected-row receipt. Paid bookkeeping remains distinct from moving money. |
| `retry_webhook` | Existing replay can construct a caller-selected completed event from local pending records and sign it with the real webhook secret. | Provider-verified event or status bound to order, reference, amount, currency and environment. Local status alone is not settlement evidence. |

Pure payout command mappings are checked against the actual canonical validators: `payout_id → payoutId`, `payout_reference → hitpayPayoutId`, notes/reason → note, and failure_reason/reason → reason. Correct field names do not repair unsafe transition semantics, so the action remains unavailable.

## Production error wrapper and diagnostics

Every canonical MCP tool is wrapped by `wrapTool`; testing only a raw adapter missed the previous loss of payment uncertainty metadata. The shared normalizer now recognizes only the literal `outcome: "unverified"`, projects a canonical UUID-or-null trace value, and supplies fixed uncertainty and reconciliation text. It does not pass arbitrary handler text, provider bodies, hints or extra metadata through. Existing SQLSTATE and safe code classification remain intact.

The generic and empty-result paths now advise checking current state before retrying. Tests exercise handlers that record an effect and then throw or return no result, as well as the real SDK around the actual wrapped payment adapter.

Telemetry persistence now observes resolved insert errors, malformed receipts, missing configuration and exceptions. A diagnostic event contains only a fixed event name, fixed insertion stage and one of four fixed categories. It never logs the row, actor, tool name, credentials, raw error or arbitrary receipt. Failure of that diagnostic logger also preserves the original tool response. The existing waitUntil path remains best effort.

This is not unified HTTP-to-tool correlation. The response UUID, application request context and database call trace still need a separate verified bridge. A missing telemetry row alone must not be treated as proof that no handler executed.

## Complete host roster

The canonical `hostGetRoster` now uses the verified session record's visibility, slug and include_host field. The old redundant session query selected no visibility, then defaulted its missing value to public; a private session could receive a public join link. Private, club and unlisted sessions now use the ID route. Explicit public or null visibility retains the existing canonical public behavior. Missing or malformed visibility is unavailable.

The reader requires exact complete participant evidence for at most 1,000 active/waitlisted users. It validates session membership, IDs, statuses, timestamps, duplicate identities and count/response consistency. Profiles are fetched in batches of 100 and require exact membership/coverage. Real nullable names are retained; missing profiles or incomplete reads cannot become a plausible successful partial roster.

Ordering remains oldest first, with precise timestamp comparison and a user-ID tie-break. Joined counts still include attended participants. A waitlisted host still counts as on the roster. Counts are not clamped to capacity. The public output contains only the established roster fields and no phone, email or payment data.

The tool declares a required strict `roster` output and validates requested-session binding and internal count/host/link consistency. Completeness is per query; no multi-query SQL snapshot isolation is claimed.

## Host/admin atomic release SQL

Forward migration: `supabase/migrations/20261125090000_omnicommerce_host_admin_release.sql`.

Original SQL byte SHA256: `f1a98853419df7c8eac98430bb4a029cd87ff6ab20573baf22c9cfe1134f2280`.

It changes only the host-kick actor gate in the existing atomic release RPC to accept the actual host or a current explicit admin role; the canonical role helper includes super-admin. It preserves service-role ACL/runtime checks, target-host protection, attended refusal, other action bindings, session-first locking, rollback and single waitlist promotion receipts. It does not introduce a separate actor-self-target restriction.

The test executes the actual November RPC and actual canonical role helper in PGlite, then applies this exact forward migration. The older session verifier alone did not load that November RPC and was insufficient evidence for this change. Agent05 must reserve/check the migration version, verify the production preconditions and caller compatibility, rehearse the exact SQL, apply it under its release procedure and read back definitions/ACLs/history. This branch does not establish production application.

## Connection status and account switching

Status readers now distinguish failed or malformed evidence from genuine empty results. `getMyAssistantStatus` returns its established Unknown result; `getMcpConnectionStatus` throws a fixed unavailable error while retaining its successful shape. Caller-owned query filters remain intact.

Both status displays bind evidence to the verified user and auth revision. The Ask query key, cached records, result envelope and rendered badge reject another account's or a legacy unbound cached status. Failed refreshes do not keep a cached Connected claim. The Connect view is actor-keyed and ignores superseded or unmounted requests. A completed manual retry cannot toast success for a previous account.

The current scope preserves disconnect behavior and auth flows. The public `/connect` page regains fixed HTTPS ChatGPT/Claude root links with `noopener noreferrer`, preserving its existing setup guide and security assertions.

## Focused evidence

These are bounded local tests with the frozen installed toolchain and one worker. Counts below identify suites/batches and overlap; they are not a single additive acceptance score.

| Area | Evidence |
| --- | --- |
| New payment adapter, actual SDK output and real payout validators | 60/60 tests passed in three files. |
| New host/admin SQL plus existing host-seat SQL | 65/65 passed: 36 new and 29 existing cases. |
| Corrected legacy payment/recovery fixtures | 25/25 passed. No original security purpose was removed. |
| Roster/host authority/read/full-control/session regression batch | 313/316 initially passed. Two old fixture failures and one reversed SDK expectation were corrected; affected old016 and SDK suites then passed 30/30 and 16/16. The other six suites had passed, including all 70 new canonical roster cases. |
| Connection server evidence and existing Connect behavior | New status-reader suite 32/32 and existing Connect UI 7/7 passed. |
| Five corrected roster/UI/legacy status suites | 85/85 passed, including all 18 actual React Query/account-switch cases and the unchanged 12 assistant-status assertions. |
| Final shared wrapper, persistence diagnostic and UI batch | 87/87 passed in seven files: uncertainty28, wrapped-payment7, persistence21, UI18, normalization9, safe-telemetry2, reason2. |

The initial UI collection failure was a jsdom declaration against a frozen install containing happy-dom. The test now uses the already-installed happy-dom; no dependency was downloaded. The old roster fixture now models selected columns, required include_host and real zoned timestamps while retaining private contact fixture values for its privacy assertion. The legacy payment fixture models actual pending-review/receipt/provider records and both canonical post-approval statuses; replay still retains the spent nonce ledger.

Independent source review cleared the payment/SQL, roster, shared wrapper/status, runtime corrections and persistence diagnostic candidates at pinned hashes. New/small files receive full ESLint; modified legacy files have changed-line review with existing debt retained or reduced. No production build was run locally. The exact combined protected guard remains a separate required delivery gate.

## Soak evidence and remaining lifecycle acceptance

The enabled hourly 72-observation task retains its original 25 November 2026 07:36:41 MYT anchor, first scheduled check at 08:36:41, and final scheduled check at 28 November 07:36:41. Observation 01 had an exact successful echo but incomplete capture of its protected-health fields. A separate manual health follow-up passed at 25 November 08:44:17.918 MYT. The original observation remains partial; the follow-up does not rewrite it.

Capture instructions were corrected without changing the schedule or anchor. Live health explicitly reports only this tool and current role enforcement. Per-family scopes, connector refresh/rotation/concurrent refresh, idle/restart behavior, revoked-consent reauthorization, PC-off persistence and elapsed 24/72-hour acceptance remain unproved. Server metadata and synthetic signed-token tests do not establish a platform client's real OAuth lifecycle.

## Generated registration checkpoint

The installed official SDK extractor regenerated the manifest, followed by the D9 smoke table and canonical inventory scripts. This source checkpoint has 236 registered tools, 65 declared output schemas, 171 remaining without outputs, 189 direct guard observations and zero orphan/problem findings. Tool names and OAuth configuration are unchanged; only the payment and roster metadata/schema entries change. The separate Agent05 operations registration is applied afterward and must regenerate these counts again. Generated-manifest/full-registry/registry focused checks passed 17/17 in three files.
