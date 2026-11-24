// Server-only decisive money-path events. The persisted order owns its
// original payment mode; a later runtime configuration change cannot turn a
// sandbox transaction into live revenue. UNIQUE(event,event_id) preserves the
// first recorded event across retries without rewriting its classification.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type StoreEventName = "checkout_start" | "payment_success" | "payment_failure" | "payment_refund";

export type StoreEventInput = {
  event: StoreEventName;
  order_id?: string | null;
  user_id?: string | null;
  amount_cents?: number | null;
  currency?: string | null;
  /** Compatibility hint only. The persisted order is authoritative. */
  mode?: "live" | "preview";
  event_id?: string;
};

export type StoreEventReceipt = {
  status: "accepted_or_duplicate" | "skipped_free_order" | "unavailable";
  reason?: "order_required" | "order_unavailable" | "original_payment_mode_unknown" |
    "invalid_amount_or_currency" | "event_write_unconfirmed";
};

async function activeVersionId(): Promise<string | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("store_deployment")
      .select("active_version_id")
      .maybeSingle();
    return error ? null : (data?.active_version_id as string | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Best-effort analytics does not block the commerce transaction. The explicit
 * receipt lets reconciliation distinguish a failed observation from zero sales.
 * It never proves payment capture; payments/refunds remain the money authority.
 */
export async function recordStoreEvent(input: StoreEventInput): Promise<StoreEventReceipt> {
  if (!input.order_id) return { status: "unavailable", reason: "order_required" };
  try {
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id,user_id,payment_mode")
      .eq("id", input.order_id)
      .maybeSingle();
    if (orderError || !order || order.id !== input.order_id) {
      return { status: "unavailable", reason: "order_unavailable" };
    }
    if (order.payment_mode === "free") return { status: "skipped_free_order" };
    const mode = order.payment_mode === "sandbox" ? "preview" :
      order.payment_mode === "live" ? "live" : null;
    if (!mode) return { status: "unavailable", reason: "original_payment_mode_unknown" };
    const currency = input.currency?.trim().toUpperCase() ?? null;
    if (!Number.isSafeInteger(input.amount_cents) || (input.amount_cents ?? -1) < 0 ||
        !currency || !/^[A-Z]{3}$/.test(currency) ||
        ((input.event === "payment_success" || input.event === "payment_refund") &&
          (input.amount_cents ?? 0) <= 0)) {
      return { status: "unavailable", reason: "invalid_amount_or_currency" };
    }
    const version_id = await activeVersionId();
    const { error } = await supabaseAdmin.from("store_events").upsert({
      event: input.event,
      event_id: input.event_id ?? order.id,
      order_id: order.id,
      user_id: order.user_id ?? null,
      amount_cents: input.amount_cents ?? null,
      currency,
      mode,
      version_id,
    }, { onConflict: "event,event_id", ignoreDuplicates: true });
    if (error) {
      console.warn("[store_events] event_write_unconfirmed");
      return { status: "unavailable", reason: "event_write_unconfirmed" };
    }
    // PostgREST ignoreDuplicates does not distinguish insertion from an
    // existing receipt. Do not claim a new conversion for both outcomes.
    return { status: "accepted_or_duplicate" };
  } catch {
    console.warn("[store_events] event_write_unconfirmed");
    return { status: "unavailable", reason: "event_write_unconfirmed" };
  }
}
