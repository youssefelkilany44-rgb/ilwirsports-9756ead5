# R34 membership authority v2 — staging matrix (NOT EXECUTED)

Scope: Agent02 backend + Agent03 exact UI proposal; Agent05 pinned R34 base 3f45d42196cc97cb3c2157d2df6f635a470e55e5. Store checkout 503aade8 frozen (42 pins). Competition deferred. Finance/media proposals excluded. All transaction scripts are REVIEW ONLY, not production migration authorization.

## Prerequisites and stop gates

- Agent05 must accept exact combined source tree, confirm no competing membership or shared webhook overlay, and acquire explicit isolated staging grant from DB owner and validation-lease owner. Never reuse production credentials or customer data. HitPay sandbox only, no live probes. Use dedicated test merchant/customer identities, isolated email/notification sinks, redacted webhook evidence.
- Inventory installed schema, all relevant function overloads, definer owners/search paths, effective role/column grants (including inherited grants, sandbox_exec), table constraints/indexes and triggers; compare exact historical migration preimages. Confirm membership v2 functions and R33 are not simultaneously active. Candidate SQL contains transactional ACL postchecks; any unexpected grant or owner incompatibility is a rollback/stop, not permission to broaden access.
- Validate official provider contract against actual sandbox payload and complete list pagination, POST response reference/amount/currency/cycle/email/host, raw endpoint HMAC, exact charge ID and recurring subscription identity, DELETE success or positive exact cancellation GET. Missing signed binding must hold. Do not infer identity from email, amount, timing or return status. Confirm actual hosted URL origins with provider; live URLs listed only as unverified allowlist policy, no live network.
- Backfill/attest prior paid HitPay subscriptions with exact provider charge history and correct canonical subscription, mode, amount, currency and event ID; don't synthesize an initial receipt from active status or elapsed time. Until exact migration/backfill reviewed, existing renewals without v2 initial receipt hold. Resolve historical orphan/abandoned/failed attempts through authorized evidence, no automatic release. Refund and external cancel/state-update events are parked rather than applying old heuristic revocation: explicit verified refund/external cancellation authority and notification/outbox recovery remain release gates.
- Review narrow source plus Agent03 caller, full semantic compiler/tests, migration dependency order/ACL, protected pre-push guard and browser. No native test, merge, publish, deployment or owner authorization is claimed by offline tests.

## Transaction matrix (isolated sandbox only)

| ID | Scenario | Required durable outcome |
|---|---|---|
| M01 | six paid tier/cycle combinations; ad-hoc and configured plan price paths | one exact priced intent and provider subscription; no entitlement before confirmed charge |
| M02 | HitPay off before claim, after claim, before ready URL; stale price/mode | no new POST or unbound URL; preserve pending operation |
| M03 | two concurrent create claims | one create lease, one POST, same actor/cycle/mode; follower in_progress or canonical ready |
| M04 | provider 5xx/timeout/malformed POST response; complete exact list later | no second POST; unique positive reference/price/currency/cycle/customer match only; atomic adoption; empty/malformed/paged/duplicate lists held |
| M05 | lost DB response after successful resolution; wrong ledger identity | read exact canonical ledger; no forged ready URL, no duplicate POST |
| M06 | browser return active/setup-only, no charge | pending; no provider fetch or membership write |
| M07 | signed successful first charge | one receipt, initial event, period, completed intent, mode; exact ID/amount/currency |
| M08 | raw body changed, shared/opposite salt, unknown endpoint, missing sub/ref conflict, wrong charge or money | hold/reject; no grant, no Store/club fallthrough |
| M09 | identical first-charge replay and response lost after DB commit | one receipt/event/period; no duplicate live receipt/notification; sandbox no customer messages |
| M10 | concurrent same charge ID across users/subscriptions | unique (mode,charge_id) fence, at most one exact grant |
| M11 | valid distinct renewal for same canonical subscription | one more cycle, distinct charge receipt; repeat exact delivery no extension |
| M12 | old subscription, wrong mode, missing charge timestamp, stale/reordered success/failure | no mutation of current agreement; explicit durable reconciliation |
| M13 | failed first charge and same ID later succeeds | failure receipt and failed intent; no entitlement until exact subsequent success, one initial period |
| M14 | failed renewal, later successful renewal | preserve paid period, one extension on exact success; expired access cannot revive from failure |
| M15 | historical initial receipts and existing active subscriptions | old events remain immutable; exact backfill/replay strategy must prove no duplicated or missed period |
| M16 | cancellation provider 204; 404/409 with exact cancelled read | provider proof before finalize; keep active status and cancellation flag until paid period_end; time-bounded reads and expiry sweep after boundary; no new subscription until confirmed |
| M17 | cancel timeout/5xx/202/404 without positive read | pending operation remains; no DB terminal flip or new POST; visible recovery |
| M18 | cancel response lost and repeated finalize; two concurrent cancel callers | one confirmed operation, one billing event; idempotent provider contract; no extra entitlement mutation |
| M19 | concurrent charge, cancel, tier switch and staff reset/revoke | lock same actor; pending cancellation holds charge/claim; confirmed cancel cannot mutate new binding; no DB-first bypass |
| M20 | admin and self-serve cancellation entrypoints; direct legacy RPC attack | authenticated old cancel/creation/settlement/retire/absence RPC denied; approved wrappers provider-first |
| M21 | pending historical manual receipt approve/replay, unauthorized staff, wrong provider, overlapping provider lane | only exact pending manual receipt, one event+period+completion atomic; duplicate no write; no new manual receipt |
| M22 | staff gift/trial and billing history | same actor lock; no payment intent/provider side effect; historical receipts preserved; history read never expires pending |
| M23 | return DTO and both UI callers: actor changed, wrong tier/cycle/mode, legacy URL-only, foreign URL/fragment/credentials/port | refuse navigation; retain explicit same-pair retry; no provider call from UI |
| M24 | Store rail/OCR positive/negative, paid/refund stock and webhook routing; existing competition receipts | existing frozen source unchanged and behavior reproduced; no membership event claims Store dedupe |
| M25 | exact receipt snapshot, wrong actor/tier, sandbox sink, delivery failure/retry | no misleading amount or duplicate send; verified outbox/recovery needed for crash after commit |
| M26 | refund, external cancellation, subscription updates | durable hold pending verified event authority; no unsafe automatic revoke; release blocked until policy and replay implemented |
| M27 | effective ACL across roles incl sandbox_exec and extra overloads, owner/inheritance/column grants | expected role matrix only; stop if alternate write/execute or unknown owner |
| M28 | apply ordered candidate in isolated staging then rollback/rehearse cutover | old callers retired atomically; no two authorities; installed catalog digest and constraints verified |

## R4 historical cancellation acceptance (part of M16/M27/M28)

- Exact installed preimages and ACLs of the owner-bound internal tier helper and monthly membership boost selector must match. Null-ended cancelled rows contribute no paid entitlement or monthly boost, before or after the finite expiry sweep; preserve row, end and history without synthesizing a date. Active null retains existing policy; finite active/cancelled access ends at the exact inclusive boundary. A valid lower tier must win over an unverified higher cancelled row. Nonfinite dates do not grant. Verify existing cached display tier separately and reconcile only using authorized historical evidence; no blanket backfill. Native owner/cron/permission and data acceptance remain held.

## Evidence to retain

Exact base and candidate tree, patch hashes, migration preimages, role/owner census, isolated grant/lease, provider environment and redacted payload contract (no secrets), each case's row counts before/after including receipt, intent, subscription, period and event IDs; logs, timestamps, independent review, rollback receipt. Agent03 verifies caller/UI contract; Agent05 controls integration, product/config SQL and release. Any failed case remains NO-GO; no competition, broad integration, finance or media adoption implied.
