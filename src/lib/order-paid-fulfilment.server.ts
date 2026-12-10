import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Shared idempotent post-paid fulfilment side effects for BOTH:
 * 1) HitPay webhook (`api.public.webhooks.hitpay.ts`)
 * 2) Admin manual payment approval (`approveManualPayment` in `payments-flow.functions.ts` / `admin.functions.ts`)
 *
 * Note: `public.orders` already runs `orders_grant_product_entitlements` DB trigger on
 * `AFTER UPDATE OF status` -> `'paid'`, which invokes `grant_product_entitlements_for_order`
 * (including M5 atomic `FOR UPDATE SKIP LOCKED` license-code assignment).
 * This module handles:
 *  - `checkAwaitingLicenseCodesAlert`: alerts admins if any entitlement fell back to `awaiting_code` (T104)
 *  - `fulfilOrderCompetitionEntitlement`: activates `flex_entry` / `league_entry` / `tournament_entry` atomically via `fulfil_paid_competition_order` RPC (T015, T113)
 */
export async function checkAwaitingLicenseCodesAlert(orderId: string): Promise<number> {
  try {
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_entitlements")
      .select("id, product_id")
      .eq("order_id", orderId)
      .eq("status", "awaiting_code");
    if (error || !Array.isArray(rows) || rows.length === 0) return 0;

    const productIds = Array.from(new Set(rows.map((r: any) => String(r.product_id))));
    try {
      await (supabaseAdmin as any).from("admin_audit_log").insert({
        actor_id: null,
        action: "store.license_codes_exhausted",
        resource_type: "orders",
        resource_id: orderId,
        metadata: {
          code: "license_codes_exhausted",
          awaiting_count: rows.length,
          product_ids: productIds,
        },
      });
    } catch (auditErr) {
      console.warn("[order-paid-fulfilment] awaiting_code audit failed", (auditErr as Error).message);
    }

    try {
      const { notifyAdmins } = await import("@/lib/notify-admins.server");
      await notifyAdmins({
        title: "[license_codes_exhausted] Order awaiting license code",
        body: `Order ${orderId.slice(0, 8)} is paid, but ${rows.length} license-code entitlement(s) had no available code in the pool. Replenish codes to fulfil.`,
        url: `/admin/orders/${orderId}`,
        dedupeKey: `license_codes_exhausted:${orderId}`,
        event: "license_codes_exhausted",
        source: "order-paid-fulfilment",
        alsoEmail: true,
      });
    } catch (notifyErr) {
      console.warn("[order-paid-fulfilment] awaiting_code alert failed", (notifyErr as Error).message);
    }

    return rows.length;
  } catch (err) {
    console.warn("[order-paid-fulfilment] checkAwaitingLicenseCodesAlert failed", (err as Error).message);
    return 0;
  }
}

export async function fulfilOrderCompetitionEntitlement(
  paidOrderId: string,
  _paidOrderInput?: { user_id?: string | null; total_cents?: number | null; currency?: string | null } | null,
  _paymentId?: string | null,
  actorId?: string | null,
): Promise<{ fulfilled: boolean; skipped: boolean }> {
  // The database checks the authoritative order, binding, target and succeeded
  // payment while holding locks. Caller-supplied snapshots are never authority.
  type ServiceRpc = (name: string, args: Record<string, unknown>) => PromiseLike<{
    data: unknown; error: { code?: string; message: string } | null;
  }>;
  const rpc = (supabaseAdmin as unknown as {rpc:ServiceRpc}).rpc.bind(supabaseAdmin);
  const { data, error } = await rpc("fulfil_paid_competition_order", {
    _order_id: paidOrderId,
    _actor_id: actorId ?? null,
  });
  if (error) {
    if (["42883", "PGRST202"].includes(String(error.code ?? ""))) {
      throw new Error("[competition_entitlement_failed] [feature_pending_migration] Competition fulfilment is not available yet");
    }
    throw new Error(`[competition_entitlement_failed] ${error.message} — reconciliation required`);
  }
  if (!data || typeof data !== "object" || !("fulfilled" in data) || !("skipped" in data) ||
      typeof data.fulfilled !== "boolean" || typeof data.skipped !== "boolean") {
    throw new Error("[competition_entitlement_failed] Invalid fulfilment result — reconciliation required");
  }
  return { fulfilled: data.fulfilled, skipped: data.skipped };
}
