import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "@/lib/mcp/tools/_confirm-token";
import { isPaidFulfillmentStatus } from "@/lib/store/order-status";

export const RetryOrderLicenseCodeInput = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().min(8).max(500),
  confirm_token: z.string().trim().min(16).max(512).optional(),
}).strict();

type Input = z.infer<typeof RetryOrderLicenseCodeInput>;
type Summary = { eligible: boolean; reason: string; status: string; waiting_count: number };
type Result =
  | { phase: "preview"; order_id: string; confirm_token: string | null; summary: Summary }
  | { phase: "completed"; order_id: string; waiting_count: number; still_awaiting: boolean };

const CONFIRM_TOOL = "retryOrderLicenseCodeFulfilment";

async function loadRetryState(orderId: string) {
  const db = supabaseAdmin as any;
  const { data: order, error: orderError } = await db
    .from("orders")
    .select("id,status")
    .eq("id", orderId)
    .maybeSingle();
  if (orderError) throw new Error("[recovery_unavailable] Could not load order");
  if (!order) throw new Error("[order_not_found] Order not found");

  const { data: entitlements, error: entitlementError } = await db
    .from("product_entitlements")
    .select("id,product_id,status")
    .eq("order_id", orderId)
    .eq("status", "awaiting_code")
    .order("id");
  if (entitlementError) throw new Error("[recovery_unavailable] Could not load awaiting license items");

  const rows = Array.isArray(entitlements) ? entitlements : [];
  const productIds = [...new Set(rows.map((row: any) => row.product_id).filter((id: unknown) => typeof id === "string"))];
  let licenseProductIds = new Set<string>();
  if (productIds.length > 0) {
    const { data: products, error: productError } = await db
      .from("products")
      .select("id,metadata")
      .in("id", productIds);
    if (productError) throw new Error("[recovery_unavailable] Could not verify license product types");
    licenseProductIds = new Set(
      (products ?? [])
        .filter((product: any) => product?.metadata?.digital_type === "license_code")
        .map((product: any) => product.id),
    );
  }

  const waiting = rows
    .filter((row: any) => licenseProductIds.has(row.product_id))
    .map((row: any) => ({ id: row.id, product_id: row.product_id }));
  return { order, waiting };
}

function summarize(order: { status?: string }, waiting: Array<{ id: string; product_id: string }>): Summary {
  if (!isPaidFulfillmentStatus(order.status)) {
    return { eligible: false, reason: "This order is not in a paid fulfillment state.", status: String(order.status ?? "unknown"), waiting_count: waiting.length };
  }
  if (waiting.length === 0) {
    return { eligible: false, reason: "This order has no license items awaiting codes.", status: order.status, waiting_count: 0 };
  }
  return {
    eligible: true,
    reason: "Paid order has license items awaiting codes.",
    status: order.status,
    waiting_count: waiting.length,
  };
}

export async function readLicenseRecoverySummary(orderId: string): Promise<Summary> {
  const { order, waiting } = await loadRetryState(orderId);
  return summarize(order, waiting);
}

/** Two-step, actor-bound admin recovery for exactly one paid fulfillment order. */
export async function retryLicenseCodeFulfilmentForAdmin(raw: Input, actorId: string): Promise<Result> {
  const input = RetryOrderLicenseCodeInput.parse(raw);
  const db = supabaseAdmin as any;
  const { data: roles, error: roleError } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", actorId);
  if (roleError || !hasAdminAuthority((roles ?? []).map((row: any) => row.role))) {
    throw new Error("[forbidden] Admin access required");
  }

  const { order, waiting } = await loadRetryState(input.order_id);
  const summary = summarize(order, waiting);
  const fingerprint = fingerprintConfirmState({
    order: { id: order.id, status: order.status },
    waiting,
    reason: input.reason,
  });
  if (!input.confirm_token) {
    const confirm_token = summary.eligible
      ? issueConfirmToken({ actorId, tool: CONFIRM_TOOL, target: input.order_id, fingerprint })
      : null;
    return { phase: "preview", order_id: input.order_id, confirm_token, summary };
  }
  if (!summary.eligible) throw new Error(`[recovery_not_eligible] ${summary.reason}`);

  const redeemed = await redeemConfirmTokens(supabaseAdmin, {
    actorId,
    tool: CONFIRM_TOOL,
    entries: [{ token: input.confirm_token, target: input.order_id, fingerprint }],
  });
  if (!redeemed.ok) throw new Error(`[${redeemed.code}] Request a fresh recovery preview`);

  // A durable intent row is required before the allocator can run. An audit
  // failure therefore fails closed and leaves the entitlement untouched.
  const { error: auditError } = await db.from("admin_audit_log").insert({
    actor_id: actorId,
    action: "store.license_code_recovery_requested",
    resource_type: "orders",
    resource_id: input.order_id,
    metadata: { reason: input.reason, fingerprint, waiting_count: waiting.length },
  });
  if (auditError) throw new Error("[audit_unavailable] License recovery was not attempted");

  const { data: allocated, error: allocationError } = await db.rpc("grant_product_entitlements_for_order", {
    _order_id: input.order_id,
  });
  if (allocationError) {
    if (["42883", "PGRST202"].includes(String(allocationError.code ?? ""))) {
      throw new Error("[recovery_unavailable] License allocation is not available yet");
    }
    throw new Error("[recovery_unavailable] License allocation retry failed; check the order");
  }
  if (!Number.isInteger(allocated) || allocated < 0) {
    throw new Error("[recovery_unavailable] License allocation returned an invalid result");
  }

  const after = await loadRetryState(input.order_id);
  if (!isPaidFulfillmentStatus(after.order.status)) {
    throw new Error("[recovery_not_eligible] This order is no longer in a paid fulfillment state");
  }
  const remaining = summarize(after.order, after.waiting).waiting_count;
  return {
    phase: "completed",
    order_id: input.order_id,
    waiting_count: remaining,
    still_awaiting: remaining > 0,
  };
}
