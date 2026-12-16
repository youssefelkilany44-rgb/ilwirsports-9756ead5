import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * A customer closing their own order.
 *
 * Why this exists: an abandoned checkout left the order pending forever, the
 * account kept saying "you have an order in motion", and the only way out was
 * to message a human. This closes it the way a real customer would.
 *
 * Deliberately narrow:
 *   - only the owner can cancel their own order;
 *   - only while it is unpaid and unfulfilled (pending, pending_review);
 *   - a paid, packed, shipped or delivered order is never cancellable here -
 *     refunds stay in the HitPay dashboard, where money is actually moved.
 * The update is guarded by the same status set, so a payment landing between
 * the read and the write leaves the order alone instead of cancelling a paid one.
 */
const CUSTOMER_CANCELLABLE = ["pending", "pending_review"] as const;

const CancelOrderInput = z.object({ orderId: z.string().uuid() }).strict();

export const cancelUnpaidOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CancelOrderInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: order, error } = await supabase
      .from("orders")
      .select("id, user_id, status")
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) return { ok: false as const, error: "read_failed" as const };
    if (!order) return { ok: false as const, error: "not_found" as const };
    if ((order.user_id as string | null) !== userId) {
      return { ok: false as const, error: "forbidden" as const };
    }
    const status = ((order.status as string | null) ?? "").toLowerCase();
    if (!(CUSTOMER_CANCELLABLE as readonly string[]).includes(status)) {
      return { ok: false as const, error: "not_cancellable" as const };
    }
    // Service client: ownership and the unpaid status were checked above, and a
    // customer's own row is not writable by status through RLS.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error: writeError } = await supabaseAdmin
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .eq("user_id", userId)
      .in("status", [...CUSTOMER_CANCELLABLE]);
    if (writeError) return { ok: false as const, error: "write_failed" as const };
    return { ok: true as const };
  });
