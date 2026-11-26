# Stock-location directory: SQL / TypeScript wire contract v1

Status: agreed metadata-only direction; isolated forward proposal. Root approved private `store_stock_location_operations` receipts. This contract is for implementation and review, not evidence that a schema is installed.

## Fixed names and boundaries

- Canonical MCP read: `store_list_locations`.
- Canonical MCP manage and HMAC tool identity: `store_manage_stock_locations`.
- New private tables: `public.store_stock_locations`, `public.store_stock_location_operations`.
- Shared TypeScript files: `src/lib/store/stock-location-contract.ts`, `stock-location.server.ts`, `stock-location.functions.ts`.
- MCP files: `src/lib/mcp/tools/store-list-locations.ts`, `store-manage-stock-locations.ts`.
- No quantities, stock assignment, default warehouse, supplier, procurement, fulfillment flag, delete operation or new canonical event is included.
- Both tables deny direct PUBLIC/anon/authenticated/service-role reads and DML. Only the service-only SECURITY DEFINER RPCs expose the bounded contract. Functions use an empty search path and explicit schema-qualified references.
- Add both tables to the existing generic admin protected-table authority, with negative tests. The database ACL is independently enforced; the application guard is an additional boundary.
- Actors come exclusively from verified server/MCP identity. The server uses the real `assertStaff(actorId, STORE_WRITE_ROLES)`; MCP uses real `requireStaff(ctx, STORE_ROLES)`. SQL admits admin, super_admin and store_manager through actual `has_role`, and locks existing qualifying `user_roles` rows for mutations. Customer, host and unauthenticated callers are denied.

## Canonical primitive rules

These rules are validators, not silent transformations between preview and confirm.

**UUID.** All DTO and JSON request UUID strings use lowercase canonical 8-4-4-4-12 hexadecimal form. SQL UUID-typed parameters naturally canonicalize on cast; do not claim that SQL can reject uppercase spelling after that cast. Public TypeScript inputs validate the canonical form, and JSON mutation payloads are checked canonically in SQL. Verified actor identity is never replaced by an input field.

**Code.** Exactly `^[a-z0-9][a-z0-9_-]{0,31}$`: 1–32 ASCII characters, lowercase, no whitespace. Code is immutable after creation and remains unique/reserved while inactive.

**Name.** 1–120 Unicode code points, measured by PostgreSQL `char_length` and TypeScript `Array.from(name).length`. Input must contain valid Unicode scalar values: reject isolated UTF-16 surrogates before preview/signing because PostgreSQL UTF-8 cannot represent them. Preserve case and normalization form; do not apply NFC/NFKC. Reject U+0000–U+001F, U+007F–U+009F, U+2028 and U+2029 anywhere. PostgreSQL text itself cannot contain U+0000. Reject leading/trailing members of this exact boundary-whitespace set: U+0009–U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF. Interior ordinary whitespace is preserved. No implicit trimming occurs in the authoritative service or confirm path.

**Version.** A positive decimal string with no leading zero, at most `9223372036854775807`. Parse with BigInt for bounds/increment checks; never coerce to JavaScript Number. Starts at `"1"` and increments once per successful metadata change.

**Timestamp.** ISO timestamp strings emitted by SQL in UTC. Preserve them exactly as opaque snapshot fields between preview/confirm; do not reformat equivalent instants. `created_at` is immutable; `updated_at` and receipt `recorded_at` are equal for a successful mutation. `recorded_at` records the operation's database time; it is not an asserted wall-clock COMMIT timestamp.

**Operation key.** Exactly 64 lowercase hexadecimal characters. It is derived by the trusted server, not accepted from browser/MCP input. The private operations table supplies its unique namespace.

All objects below are strict: reject unknown keys at the direct contract/service/function/SQL JSON boundary. The installed MCP SDK may strip unknown raw-shape fields before invoking a handler; transport tests should prove that stripped actor/tool/key hints cannot redirect authority, rather than claiming arbitrary-field rejection by the SDK.

## DTOs

```ts
type Location = {
  id: UUID;
  code: string;
  name: string;
  is_active: boolean;
  version: string;
  created_at: string;
  updated_at: string;
};

type MutationRequest =
  | { operation: "create"; code: string; name: string; expected: null }
  | { operation: "edit"; location_id: UUID; name: string; expected: Location }
  | { operation: "deactivate"; location_id: UUID; expected: Location }
  | { operation: "reactivate"; location_id: UUID; expected: Location };

type ListResult = {
  schema_version: 1;
  coverage: "location_directory_only";
  items: Location[];
  next_cursor: UUID | null;
  complete: boolean;
};

type SnapshotResult = {
  schema_version: 1;
  location: Location | null;
};

type OperationReceipt = {
  receipt_id: UUID;
  actor_id: UUID;
  operation_key: string;
  location_id: UUID;
  request: MutationRequest;
  before: Location | null;
  after: Location;
  recorded_at: string;
};

type ConfirmResult = {
  schema_version: 1;
  changed: boolean;
  already_applied: boolean;
  receipt: OperationReceipt;
};
```

A successful fresh mutation returns `changed:true, already_applied:false`. An exact replay returns `changed:false, already_applied:true`. They are mutually exclusive and exhaustive. Fresh no-op requests are errors, not successful zero-change receipts.

The receipt's request is the exact approved canonical request. `actor_id` and `operation_key` must match the server call; `location_id === after.id`; non-null `before.id` also matches. Create has `before:null`, `after.version:"1"`, `after.is_active:true`, the requested code/name, and equal creation/update/receipt times. Its generated ID is durable: exact create replay returns that same original ID.

For other operations, `before` exactly equals `request.expected` and its ID equals `request.location_id`. `after` retains ID, code and creation time, increments version by exactly one, and has update time equal to receipt time. Edit changes only name; deactivate changes only active true→false; reactivate changes only active false→true. Editing an inactive row is permitted. A receipt returned after later changes remains the historical result of its operation.

## RPCs

### 1. List current directory

```text
public.store_list_stock_locations_v1(
  p_actor uuid,
  p_include_inactive boolean DEFAULT false,
  p_after_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
) RETURNS jsonb  -- ListResult
```

`p_limit` is 1–100 inclusive. `p_include_inactive` and `p_limit` cannot be null. Filter by active status before pagination; order by UUID `id` ascending and use `id > p_after_id`. Read limit+1 in a single statement snapshot. If another row exists, return the first limit rows, `complete:false`, and the last returned UUID as `next_cursor`. Otherwise return `complete:true, next_cursor:null`.

This UUID order is stable keyset order, not chronology and not a promise of a frozen multi-page snapshot. An empty verified page is `items:[], complete:true, next_cursor:null`. SQL/provider/parse failure is unavailable, never an empty page. Response rows are current metadata at the read statement.

### 2. Read one current snapshot

```text
public.store_stock_location_snapshot_v1(
  p_actor uuid,
  p_location_id uuid DEFAULT NULL,
  p_code text DEFAULT NULL
) RETURNS jsonb  -- SnapshotResult
```

Exactly one selector must be non-null. Code must already be canonical. Inactive rows are returned. Missing rows return `location:null`; missing/uninstalled RPC, malformed response or database failure does not.

Create preview calls by code and requires verified absence. Existing-row preview calls by ID and requires a real row. Validate that a returned ID/code matches the requested selector before signing. There is no separate arbitrary account selector.

### 3. Confirm one signed management operation

```text
public.store_confirm_stock_location_v1(
  p_actor uuid,
  p_request jsonb,
  p_key text
) RETURNS jsonb  -- ConfirmResult
```

The application is the cryptographic boundary: it verifies the existing HMAC token before invoking this service-only RPC. SQL does not independently possess the HMAC secret or authenticate an arbitrary signature string. SQL checks the service caller, real staff membership, strict request/key shapes, exact replay identity and locked database state.

A transaction serializes a key, locks current qualifying role rows, and checks for an existing operation receipt. Equal actor/key/request returns that immutable receipt. Any changed actor/request under the key refuses. Replay precedes fresh row/CAS/no-op checks so later metadata changes cannot rewrite or invalidate the original receipt.

For a fresh create, the code must still be absent; a unique constraint resolves competing creates. The database generates the location UUID. For other operations, lock the existing row and compare the entire canonical `expected` snapshot, including version, before any write. There is no ABA bypass because successful changes increment the explicit version. Reject unchanged actions and version exhaustion before mutation.

The metadata change and immutable operation receipt commit or roll back together. A receipt insertion failure must roll back the row change. Neither table permits direct app/service mutation, and operation receipts reject UPDATE/DELETE/TRUNCATE independently of API grants. No `store_audit_log` write or new canonical event is part of this package.

## Public service / function / MCP inputs

Suggested exported schemas are `stockLocationListInputSchema`, `stockLocationMutationRequestSchema`, `stockLocationManageInputSchema`, with exported result DTO schemas/types; the TS owner may name exports consistently as long as these wire fields/names remain fixed.

List public input:

```ts
{ include_inactive?: boolean; cursor?: UUID; limit?: number }
```

Apply defaults false/50 once, pass cursor as `p_after_id` or null, and never pass an input actor.

Manage public input:

```ts
type ManageInput =
  | { mode: "preview"; request:
        | { operation: "create"; code: string; name: string }
        | { operation: "edit"; location_id: UUID; name: string }
        | { operation: "deactivate"; location_id: UUID }
        | { operation: "reactivate"; location_id: UUID } }
  | { mode: "confirm"; request: MutationRequest; confirmation_token: string };
```

Preview adds the actual `expected` field after a current RPC read; clients cannot supply old snapshots or tokens in preview. Preview returns:

```ts
{ mode: "preview"; request: MutationRequest; confirmation_token: string }
```

Confirm returns:

```ts
{ mode: "confirmed"; result: ConfirmResult }
```

Preview performs no mutation. Refuse create when the code already exists, missing existing targets, unchanged edit/activation requests and version exhaustion before issuing a token. Confirm performs no new current-state read before the SQL confirm call: validate the request, verify token and invoke exactly the approved request/key. Validate the entire returned receipt and state-transition equations against the call. A caller may fetch the current directory afterward, but must keep read failure separate from the already confirmed operation.

### Exact HMAC bindings

Let `TOOL = "store_manage_stock_locations"` and define:

```ts
snapshotVector = [
  expected.id, expected.code, expected.name, expected.is_active,
  expected.version, expected.created_at, expected.updated_at,
];
createFingerprintVector = [1, "create", request.code, request.name, null];
editFingerprintVector = [1, "edit", request.location_id, request.name, snapshotVector];
deactivateFingerprintVector = [1, "deactivate", request.location_id, snapshotVector];
reactivateFingerprintVector = [1, "reactivate", request.location_id, snapshotVector];
target = request.operation === "create"
  ? "stock_location:code:" + request.code
  : "stock_location:id:" + request.location_id;
```

Fingerprint these vectors with the existing `fingerprintConfirmState`. Issue/verify with the verified actor, TOOL, target and fingerprint. After verification derive `p_key = fingerprintConfirmState([TOOL, actorId, verified.nonce])`. Do not perform a separate token-consumption write: the private operation receipt consumes that nonce-derived key transactionally.

Keep the existing token lifetime. An unknown confirm outcome can retry the identical request while its token is valid. Expired-token recovery is not provided by this package. Do not read current metadata and call that proof of whether a past operation committed; a new preview represents a new decision.

## Database errors and service mapping

| Exact SQL message / condition | SQLSTATE | Service code | Recovery meaning |
|---|---|---|---|
| `STOCK_LOCATION_FORBIDDEN` | `42501` | `forbidden` | Service/staff authority absent; no mutation or receipt disclosure. |
| `STOCK_LOCATION_INVALID_INPUT` | `22023` | `invalid_input` | Malformed/noncanonical request, key, selector or pagination. |
| `STOCK_LOCATION_NOT_FOUND` | `P0002` | `not_found` | Fresh existing-row operation target no longer exists. |
| `STOCK_LOCATION_CODE_EXISTS` | `23505` | `conflict` | Create code is already reserved, including inactive rows. |
| `STOCK_LOCATION_STALE_PREVIEW` | `40001` | `confirmation_stale` | Current row differs from the approved complete snapshot. |
| `STOCK_LOCATION_UNCHANGED` | `22023` | `conflict` | Fresh edit/activation would change nothing. |
| `STOCK_LOCATION_VERSION_EXHAUSTED` | `22003` | `conflict` | Revision cannot advance; administrative repair is required. |
| `STOCK_LOCATION_IDEMPOTENCY_CONFLICT` | `22023` | `idempotency_conflict` | Key already belongs to another actor/request. |
| `STOCK_LOCATION_BUSY` | `55P03` | `backend_unavailable` | Bounded lock refusal; retry the same still-valid confirmation. |
| `STOCK_LOCATION_CORRUPT_RECEIPT` | `P0001` | `backend_unavailable` | Stored or returned receipt cannot be verified. |
| Malformed response, missing SQL, provider throw/failure or unknown SQL error | Any other or absent state | `backend_unavailable` | Result cannot be verified; never fabricate success, empty or missing data. |

Only an exact message from the first nine rows together with its exact SQLSTATE establishes a database refusal for the current attempt. Do not use substring matching or infer refusal from a SQLSTATE alone. `CORRUPT_RECEIPT`, provider throws, wrong/missing SQLSTATE, malformed success/receipt and unknown errors remain unverified outcomes. A refused retry does not settle an earlier unknown attempt: the UI must retain that earlier uncertainty. This classification does not change the success DTO or add fields to the RPC.

The native immutability guard emits `STOCK_LOCATION_RECEIPT_IMMUTABLE` with SQLSTATE `42501` on forbidden operation-table mutation. This is not an advertised manage action. HMAC failures/expiry map to `confirmation_stale` before SQL; this proves that the current call did not invoke SQL, not that an earlier call never committed. Return bounded safe messages; do not expose raw provider/SQL diagnostics.

## Ownership and acceptance

Database author owns only `proposals/stock-location-directory/`: candidate SQL, wire/release contracts and native harness. TS owner uses `proposals/stock-location-directory-ts/` for contracts/service/functions/MCP and tests. Root owns actual application, UI, protected-table integration, central registry/generated files and runtime. No remote writes or native runs by proposal authors.

Meaningful tests must prove both private-table ACLs, real role checks and role revocation, request/case/code-point rules, duplicate code races, full CAS, identical/different-key contention, exact rollback on receipt failure, immutable receipts, original create ID replay after later edits, unavailable versus empty, generic-admin guard refusal, and unchanged global stock/order state. Service and real SDK tests prove their own boundaries separately; mocked results are not native SQL evidence.

