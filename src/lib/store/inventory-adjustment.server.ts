import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";
import {
  inventoryAdjustmentInputSchema,
  inventorySnapshotSchema,
  inventoryReceiptSchema,
  inventoryHistoryInputSchema,
  inventoryHistoryResultSchema,
  validateInventoryTarget,
  type InventoryAdjustmentResult,
  type InventorySnapshot,
} from "./inventory-adjustment-contract";

const TOOL = "store_adjust_inventory";
const ACTION = "store.inventory.adjusted.v1";
type InventoryRpc = (
  name: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
const rpc = (name: string, args: Record<string, unknown>) =>
  (supabaseAdmin as unknown as {rpc:InventoryRpc}).rpc.bind(supabaseAdmin)(name, args);
const messages: Record<string, [string, string]> = {
  INVENTORY_FORBIDDEN: ["forbidden", "Staff access required."],
  INVENTORY_NOT_FOUND: ["not_found", "Variant or product no longer exists."],
  INVENTORY_UNSUPPORTED_KIND: [
    "invalid_input",
    "Manual physical stock adjustment is unavailable for this product kind.",
  ],
  INVENTORY_RECONCILIATION_REQUIRED: [
    "conflict",
    "Existing stock needs reconciliation before adjustment.",
  ],
  INVENTORY_INVALID_ADJUSTMENT: ["invalid_input", "Invalid stock target, reason or snapshot."],
  INVENTORY_STALE_PREVIEW: ["confirmation_stale", "Stock or variant changed. Preview again."],
  INVENTORY_RESERVED_STOCK: ["conflict", "Target would consume held stock."],
  INVENTORY_IDEMPOTENCY_CONFLICT: [
    "idempotency_conflict",
    "This operation key belongs to a different adjustment.",
  ],
};
export class InventoryAdjustmentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly attemptOutcome: "not_applied" | "unverified" = "unverified",
  ) {
    super(message);
  }
}
function failRpc(message: string, sqlstate?: string): never {
  const required = message === "INVENTORY_FORBIDDEN" ? "42501" : message === "INVENTORY_INVALID_ADJUSTMENT" ? "22023" : "P0001";
  const found = Object.hasOwn(messages, message) && sqlstate === required ? messages[message] : undefined;
  if (found) throw new InventoryAdjustmentError(found[0], found[1], "not_applied");
  throw new InventoryAdjustmentError(
    "backend_unavailable",
    "Inventory operation could not be verified. Retry the same confirmation or inspect history.",
  );
}
function fingerprint(snapshot: InventorySnapshot, newStock: number, reason: string) {
  // Fixed-order scalar vector: the token binds exact version, held stock, actor and requested effect.
  return fingerprintConfirmState([
    snapshot.variant_id,
    snapshot.product_id,
    snapshot.version,
    snapshot.stock,
    snapshot.reserved,
    newStock,
    reason,
  ]);
}
export type InventoryAdjustmentTool = "store_adjust_inventory" | "store_set_inventory";

export async function executeInventoryAdjustment(
  actorId: string,
  raw: unknown,
  tool: InventoryAdjustmentTool = TOOL,
): Promise<InventoryAdjustmentResult> {
  await assertStaff(actorId, STORE_WRITE_ROLES);
  if (tool !== TOOL && tool !== "store_set_inventory") {
    throw new InventoryAdjustmentError("invalid_input", "Inventory command unavailable.");
  }
  const input = inventoryAdjustmentInputSchema.parse(raw);
  if (input.mode === "preview") {
    const { data, error } = await rpc("store_inventory_adjustment_snapshot_v1", {
      p_actor: actorId,
      p_variant: input.variant_id,
    });
    if (error !== null) failRpc(error?.message ?? "", error?.code);
    const parsed = inventorySnapshotSchema.safeParse(data);
    if (!parsed.success || parsed.data.variant_id !== input.variant_id) failRpc("");
    const snapshot = parsed.data;
    const refusal = validateInventoryTarget(snapshot, input.new_stock, input.reason);
    if (refusal) throw new InventoryAdjustmentError("invalid_input", refusal, "not_applied");
    const confirmation_token = issueConfirmToken({
      actorId,
      tool,
      target: input.variant_id,
      fingerprint: fingerprint(snapshot, input.new_stock, input.reason),
    });
    return {
      mode: "preview",
      snapshot,
      new_stock: input.new_stock,
      reason: input.reason,
      confirmation_token,
    };
  }
  const snapshot = input.snapshot!;
  const refusal = validateInventoryTarget(snapshot, input.new_stock, input.reason);
  if (refusal) throw new InventoryAdjustmentError("invalid_input", refusal, "not_applied");
  const verified = verifyConfirmToken({
    token: input.confirmation_token!,
    actorId,
    tool,
    target: input.variant_id,
    fingerprint: fingerprint(snapshot, input.new_stock, input.reason),
  });
  if (!verified.ok)
    throw new InventoryAdjustmentError(
      "confirmation_stale",
      "Confirmation invalid or expired. Reconcile the original receipt using store_get_inventory_history before seeking a new approval.",
      "not_applied",
    );
  // The signed nonce is consumed by the same transactional audit insert as the stock mutation.
  // No separate token redemption that could burn a valid token before a failed transaction.
  const key = fingerprintConfirmState([tool, actorId, verified.nonce]);
  const { data, error } = await rpc("store_confirm_inventory_adjustment_v1", {
    p_actor: actorId,
    p_variant: input.variant_id,
    p_product: snapshot.product_id,
    p_version: snapshot.version,
    p_expected_stock: snapshot.stock,
    p_expected_reserved: snapshot.reserved,
    p_new_stock: input.new_stock,
    p_reason: input.reason,
    p_key: key,
  });
  if (error !== null) failRpc(error?.message ?? "", error?.code);
  const parsed = inventoryReceiptSchema.safeParse(data);
  if (!parsed.success) failRpc("");
  const receipt = parsed.data;
  if (
    receipt.variant_id !== input.variant_id ||
    receipt.changed === receipt.already_applied ||
    receipt.before.product_id !== snapshot.product_id ||
    receipt.before.version !== snapshot.version ||
    receipt.before.stock !== snapshot.stock ||
    receipt.before.reserved !== snapshot.reserved ||
    receipt.after.product_id !== snapshot.product_id ||
    receipt.after.stock !== input.new_stock ||
    receipt.after.reserved !== snapshot.reserved ||
    receipt.after.reason !== input.reason
  )
    failRpc("");
  return { mode: "confirmed", receipt };
}

export async function readInventoryAdjustmentHistory(actorId: string, raw: unknown) {
  await assertStaff(actorId, STORE_WRITE_ROLES);
  const input = inventoryHistoryInputSchema.parse(raw);
  // UUID keyset pagination over the same audit ledger, not a mutable offset.
  // Return created_at for display; ordering is stable ID order, not chronological.
  let q = supabaseAdmin
    .from("store_audit_log")
    .select("id,created_at,before,after,entity_id,entity,action",{count:"exact"})
    .eq("action", ACTION)
    .eq("entity", "product_variants")
    .eq("entity_id", input.variant_id)
    .order("id", { ascending: true })
    .limit(input.limit + 1);
  if (input.cursor) q = q.gt("id", input.cursor);
  const { data, error, count } = await q;
  if (error !== null || !Array.isArray(data) || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || data.length !== Math.min(count,input.limit+1) || data.some((r,i)=>r.entity_id!==input.variant_id || r.entity!=="product_variants" || r.action!==ACTION || (input.cursor!==undefined&&r.id<=input.cursor) || (i>0&&data[i-1].id>=r.id))) failRpc(error?.message ?? "", error?.code);
  const items = data.slice(0, input.limit).map(({id,created_at,before,after})=>({id,created_at,before,after}));
  const complete = data.length <= input.limit;
  const parsed = inventoryHistoryResultSchema.safeParse({
    items,
    complete,
    next_cursor: complete ? null : (items.at(-1)?.id ?? null),
    coverage: "manual_adjustments_only",
  });
  if (!parsed.success) failRpc("");
  return parsed.data;
}
