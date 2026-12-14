import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Forbidden");
}

export const listWebhookEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number; provider?: string }) =>
    z
      .object({
        limit: z.number().int().min(1).max(200).default(50),
        provider: z.string().max(20).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await requireAdmin(supabase, userId);
    let q = supabase
      .from("webhook_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.provider) q = q.eq("provider", data.provider);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const listPaymentAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) =>
    z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await requireAdmin(supabase, userId);
    const { data: rows, error } = await supabase
      .from("payment_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Public-to-user receipt status for an order — drives the UI indicator on
 * /checkout/success and /orders. Returns: receipt_uploaded, payment_status,
 * order_status, has_audit_trail. */
export const getOrderReceiptStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string }) => z.object({ order_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabase, userId } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select(
        "id, user_id, status, payment_mode, total_cents, currency, commerce_quote, order_items(id, variant_id, quantity, product_title, variant_label, unit_price_cents, customer_input_snapshot)",
      )
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order || order.user_id !== userId) throw new Error("Order not found");

    const { data: payment } = await supabase
      .from("payments")
      .select(
        "id, status, provider, provider_ref, created_at, rejection_reason_code, rejection_customer_note",
      )
      .eq("order_id", order.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Phase E Task 3: a FREE claim writes no `commerce_quote`, so every
    // fulfilment predicate on the receipt page fell back to its legacy parcel
    // default — the claimer of a PDF read "Your order is on its way." and got
    // no download button (live order a099bd6d). `orderFulfilmentLinesById`
    // returns the quote's own lines when it has them and derives them from the
    // catalogue when it does not. Ownership is already proven above.
    const { orderFulfilmentLinesById } = await import("@/lib/store/order-fulfilment.server");
    const fulfilmentLines = await orderFulfilmentLinesById(order.id);

    return {
      order_id: order.id,
      order_status: order.status,
      status: order.status,
      payment_mode: (order as any).payment_mode,
      commerce_quote: (order as any).commerce_quote ?? null,
      /** Fulfilment truth for every Phase E predicate. See above. */
      fulfilment_lines: fulfilmentLines,
      payment_status: payment?.status ?? null,
      /**
       * Why the latest payment was refused, for the customer who owns the
       * order. Null unless that payment actually failed; the internal note is
       * not in this payload and never should be.
       */
      rejection:
        payment?.status === "failed"
          ? {
              reason_code: (payment as any).rejection_reason_code ?? null,
              customer_note: (payment as any).rejection_customer_note ?? null,
            }
          : null,
      payment_provider: payment?.provider ?? null,
      provider_ref: payment?.provider_ref ?? null,
      receipt_reference: order.id, // unified reference used by both rails
      total_cents: (order as any).total_cents ?? 0,
      currency: (order as any).currency ?? "MYR",
      order_items: (order as any).order_items ?? [],
    };
  });

/**
 * Health check for HitPay payment rail configuration.
 * Reports mode, API key presence, salt presence, and readiness.
 * NEVER leaks secrets.
 */
export const getHitpayRailHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await requireAdmin(supabase, userId);
    const { resolveHitpayCredentialPresence } = await import("@/lib/hitpay-runtime.server");
    // Merge the Vault slot metadata with the environment names. Reading only
    // process.env made saved live/sandbox keys report "Absent" on this page.
    return resolveHitpayCredentialPresence();
  });
