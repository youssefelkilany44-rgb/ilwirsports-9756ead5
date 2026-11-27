import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, StaffAccessError, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
  verifyConfirmTokenEnvelope,
} from "@/lib/mcp/tools/_confirm-token";
import {
  STOCK_LOCATION_MAX_VERSION,
  stockLocationUuidSchema,
  stockLocationListInputSchema,
  stockLocationListResultSchema,
  stockLocationManageInputSchema,
  stockLocationSnapshotResultSchema,
  stockLocationConfirmResultSchema,
  type StockLocation,
  type StockLocationMutationRequest,
  type StockLocationListResult,
  type StockLocationManageResult,
  type StockLocationConfirmResult,
  type StockLocationErrorCode,
} from "./stock-location-contract";

const TOOL = "store_manage_stock_locations";
type RpcName =
  | "store_list_stock_locations_v1"
  | "store_stock_location_snapshot_v1"
  | "store_confirm_stock_location_v1"
  | "store_recover_stock_location_receipt_v1";
type StockLocationDatabase = {
  rpc(name: RpcName, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};
// Neither private table is directly readable/writable by the service client.
// Keep the transitional typed surface limited to these reviewed RPCs.
const database = supabaseAdmin as unknown as StockLocationDatabase;
export class StockLocationError extends Error {
  constructor(
    readonly code: StockLocationErrorCode,
    message: string,
    readonly attemptOutcome: "not_applied" | "unverified" = "unverified",
  ) {
    super(message);
    this.name = "StockLocationError";
  }
}
const unavailable =
  "The directory result could not be verified. If this followed a confirmation, retry the identical request; expired tokens can only recover an existing receipt.";
const errors: Record<string, [StockLocationErrorCode, string, string]> = {
  STOCK_LOCATION_FORBIDDEN: ["forbidden", "Store staff access required.", "42501"],
  STOCK_LOCATION_INVALID_INPUT: [
    "invalid_input",
    "Supply the exact canonical location request and preview.",
    "22023",
  ],
  STOCK_LOCATION_NOT_FOUND: ["not_found", "The location no longer exists.", "P0002"],
  STOCK_LOCATION_CODE_EXISTS: [
    "conflict",
    "This code is already reserved, including by an inactive location.",
    "23505",
  ],
  STOCK_LOCATION_STALE_PREVIEW: [
    "confirmation_stale",
    "The location changed. Read it again and review a new preview.",
    "40001",
  ],
  STOCK_LOCATION_UNCHANGED: ["conflict", "The requested location metadata is unchanged.", "22023"],
  STOCK_LOCATION_VERSION_EXHAUSTED: [
    "conflict",
    "The location version cannot advance; administrative repair is required.",
    "22003",
  ],
  STOCK_LOCATION_IDEMPOTENCY_CONFLICT: [
    "idempotency_conflict",
    "This operation key belongs to a different actor or request.",
    "22023",
  ],
  STOCK_LOCATION_BUSY: [
    "backend_unavailable",
    "The location operation is busy. Retry the identical confirmation while its token is valid.",
    "55P03",
  ],
};

async function authorize(actorId: string) {
  if (!stockLocationUuidSchema.safeParse(actorId).success) {
    throw new StockLocationError(
      "forbidden",
      "A verified store staff identity is required.",
      "not_applied",
    );
  }
  try {
    await assertStaff(actorId, STORE_WRITE_ROLES);
  } catch (error) {
    if (error instanceof StaffAccessError)
      throw new StockLocationError("forbidden", "Store staff access required.", "not_applied");
    throw new StockLocationError(
      "role_check_failed",
      "Store staff authority could not be verified.",
      "not_applied",
    );
  }
}
function failDatabase(error?: unknown): never {
  const message =
    error && typeof error === "object" && "message" in error && typeof error.message === "string"
      ? error.message
      : "";
  const sqlstate =
    error && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code
      : "";
  // Only a reviewed, exact PostgreSQL refusal pair proves rollback of this
  // attempt. Substrings, provider exceptions and corrupted receipts cannot.
  const detail = Object.entries(errors).find(
    ([name, entry]) => message === name && sqlstate === entry[2],
  )?.[1];
  if (detail) throw new StockLocationError(detail[0], detail[1], "not_applied");
  throw new StockLocationError("backend_unavailable", unavailable);
}
async function rpc(name: RpcName, args: Record<string, unknown>): Promise<unknown> {
  let result: { data: unknown; error: unknown };
  try {
    result = await database.rpc(name, args);
  } catch {
    failDatabase();
  }
  if (!result || typeof result !== "object" || !("data" in result) || !("error" in result))
    failDatabase();
  if (result.error !== null) failDatabase(result.error);
  return result.data;
}
function snapshotVector(location: StockLocation) {
  return [
    location.id,
    location.code,
    location.name,
    location.is_active,
    location.version,
    location.created_at,
    location.updated_at,
  ];
}
function requestVector(request: StockLocationMutationRequest) {
  switch (request.operation) {
    case "create":
      return [1, "create", request.code, request.name, null];
    case "edit":
      return [1, "edit", request.location_id, request.name, snapshotVector(request.expected)];
    case "deactivate":
      return [1, "deactivate", request.location_id, snapshotVector(request.expected)];
    case "reactivate":
      return [1, "reactivate", request.location_id, snapshotVector(request.expected)];
  }
}
function target(request: StockLocationMutationRequest) {
  return request.operation === "create"
    ? `stock_location:code:${request.code}`
    : `stock_location:id:${request.location_id}`;
}
function sameLocation(left: StockLocation | null, right: StockLocation | null) {
  return left === null || right === null
    ? left === right
    : JSON.stringify(snapshotVector(left)) === JSON.stringify(snapshotVector(right));
}
function requireChange(request: StockLocationMutationRequest) {
  if (request.operation === "create") return;
  if (BigInt(request.expected.version) === STOCK_LOCATION_MAX_VERSION) {
    throw new StockLocationError(
      "conflict",
      errors.STOCK_LOCATION_VERSION_EXHAUSTED[1],
      "not_applied",
    );
  }
  if (
    (request.operation === "edit" && request.name === request.expected.name) ||
    (request.operation === "deactivate" && !request.expected.is_active) ||
    (request.operation === "reactivate" && request.expected.is_active)
  ) {
    throw new StockLocationError("conflict", errors.STOCK_LOCATION_UNCHANGED[1], "not_applied");
  }
}
async function snapshot(actorId: string, selector: { code: string } | { location_id: string }) {
  const raw = await rpc("store_stock_location_snapshot_v1", {
    p_actor: actorId,
    p_location_id: "location_id" in selector ? selector.location_id : null,
    p_code: "code" in selector ? selector.code : null,
  });
  const parsed = stockLocationSnapshotResultSchema.safeParse(raw);
  if (!parsed.success) failDatabase();
  const location = parsed.data.location;
  if (
    location &&
    (("code" in selector && location.code !== selector.code) ||
      ("location_id" in selector && location.id !== selector.location_id))
  )
    failDatabase();
  return location;
}
function validateReceipt(
  raw: unknown,
  actorId: string,
  key: string,
  request: StockLocationMutationRequest,
): StockLocationConfirmResult {
  const parsed = stockLocationConfirmResultSchema.safeParse(raw);
  if (!parsed.success) failDatabase();
  const result = parsed.data;
  const { receipt } = result;
  if (
    receipt.actor_id !== actorId ||
    receipt.operation_key !== key ||
    JSON.stringify(requestVector(receipt.request)) !== JSON.stringify(requestVector(request)) ||
    receipt.location_id !== receipt.after.id ||
    receipt.after.updated_at !== receipt.recorded_at
  )
    failDatabase();
  const after = receipt.after;
  if (request.operation === "create") {
    if (
      receipt.before !== null ||
      after.code !== request.code ||
      after.name !== request.name ||
      !after.is_active ||
      after.version !== "1" ||
      after.created_at !== receipt.recorded_at
    )
      failDatabase();
  } else {
    const before = request.expected;
    if (
      !sameLocation(receipt.before, before) ||
      receipt.location_id !== request.location_id ||
      after.code !== before.code ||
      after.created_at !== before.created_at ||
      BigInt(after.version) !== BigInt(before.version) + 1n
    )
      failDatabase();
    if (request.operation === "edit") {
      if (after.name !== request.name || after.is_active !== before.is_active) failDatabase();
    } else if (
      after.name !== before.name ||
      after.is_active !== (request.operation === "reactivate")
    )
      failDatabase();
  }
  return result;
}

export async function listStockLocations(
  actorId: string,
  raw: unknown,
): Promise<StockLocationListResult> {
  await authorize(actorId);
  const parsed = stockLocationListInputSchema.safeParse(raw);
  if (!parsed.success)
    throw new StockLocationError(
      "invalid_input",
      "Supply canonical directory filters, cursor and limit.",
      "not_applied",
    );
  const input = parsed.data;
  const response = await rpc("store_list_stock_locations_v1", {
    p_actor: actorId,
    p_include_inactive: input.include_inactive,
    p_after_id: input.cursor ?? null,
    p_limit: input.limit,
  });
  const result = stockLocationListResultSchema.safeParse(response);
  if (
    !result.success ||
    result.data.items.length > input.limit ||
    (!result.data.complete && result.data.items.length !== input.limit) ||
    result.data.items.some(
      (item) =>
        (!input.include_inactive && !item.is_active) ||
        (input.cursor !== undefined && item.id <= input.cursor),
    )
  )
    failDatabase();
  return result.data;
}

export async function manageStockLocation(
  actorId: string,
  raw: unknown,
): Promise<StockLocationManageResult> {
  await authorize(actorId);
  const parsed = stockLocationManageInputSchema.safeParse(raw);
  if (!parsed.success)
    throw new StockLocationError(
      "invalid_input",
      "Supply the exact mode, location request and confirmation fields.",
      "not_applied",
    );
  const input = parsed.data;
  if (input.mode === "preview") {
    const requested = input.request;
    let request: StockLocationMutationRequest;
    if (requested.operation === "create") {
      if (await snapshot(actorId, { code: requested.code })) {
        throw new StockLocationError(
          "conflict",
          errors.STOCK_LOCATION_CODE_EXISTS[1],
          "not_applied",
        );
      }
      request = { ...requested, expected: null };
    } else {
      const expected = await snapshot(actorId, { location_id: requested.location_id });
      if (!expected)
        throw new StockLocationError(
          "not_found",
          errors.STOCK_LOCATION_NOT_FOUND[1],
          "not_applied",
        );
      request = { ...requested, expected };
    }
    requireChange(request);
    let confirmation_token: string;
    try {
      confirmation_token = issueConfirmToken({
        actorId,
        tool: TOOL,
        target: target(request),
        fingerprint: fingerprintConfirmState(requestVector(request)),
      });
    } catch {
      throw new StockLocationError(
        "backend_unavailable",
        "Location confirmation is unavailable. No operation was submitted.",
        "not_applied",
      );
    }
    return { mode: "preview", request, confirmation_token };
  }

  const request = input.request;
  requireChange(request);
  let verified: ReturnType<typeof verifyConfirmToken>;
  try {
    verified = verifyConfirmToken({
      token: input.confirmation_token,
      actorId,
      tool: TOOL,
      target: target(request),
      fingerprint: fingerprintConfirmState(requestVector(request)),
    });
  } catch {
    throw new StockLocationError(
      "backend_unavailable",
      "Location confirmation could not be verified. No operation was submitted.",
      "not_applied",
    );
  }
  if (!verified.ok) {
    if(verified.code==="confirm_token_expired"){
      const envelope=verifyConfirmTokenEnvelope({token:input.confirmation_token,actorId,tool:TOOL,target:target(request)});
      if(envelope.ok&&envelope.expired&&envelope.fingerprint===fingerprintConfirmState(requestVector(request))){
        const key=fingerprintConfirmState([TOOL,actorId,envelope.nonce]);
        const receipt=await rpc("store_recover_stock_location_receipt_v1",{p_actor:actorId,p_request:request,p_key:key});
        if(receipt!==null){
          const result=validateReceipt(receipt,actorId,key,request);
          if(!result.already_applied||result.changed)failDatabase();
          return {mode:"confirmed",result};
        }
        throw new StockLocationError("backend_unavailable","No committed receipt is currently visible. The earlier outcome remains unresolved; an expired token cannot write.","unverified");
      }
    }
    throw new StockLocationError(
      "confirmation_stale",
      "Confirmation is invalid, changed or expired. This request was not submitted. An earlier unknown outcome remains unresolved; a fresh preview does not recover its receipt.",
      "not_applied",
    );
  }
  const key = fingerprintConfirmState([TOOL, actorId, verified.nonce]);
  // The private operation receipt consumes this key atomically with the
  // metadata mutation. Never spend the token in a separate write or re-read
  // current metadata before SQL has had the opportunity to replay its receipt.
  const response = await rpc("store_confirm_stock_location_v1", {
    p_actor: actorId,
    p_request: request,
    p_key: key,
  });
  return { mode: "confirmed", result: validateReceipt(response, actorId, key, request) };
}
