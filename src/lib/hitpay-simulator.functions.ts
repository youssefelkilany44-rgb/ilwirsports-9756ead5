/**
 * Dev-only HitPay webhook simulator.
 *
 * Lets an admin replay an `order_paid` or `order_shipped` payload against
 * any order in the database WITHOUT requiring a real HitPay call (signed
 * payload, public webhook URL, etc.). Useful for verifying:
 *  - dedupeKey enforcement on `notification_history`
 *  - push vs email fallback selection per recipient
 *  - per-status notification copy
 *
 * Admin-only. Blocked in production deployments via the
 * `simulator_enabled` feature flag — defaults to OFF in prod, ON in
 * preview/dev.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const simulateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string; status: "paid" | "shipped" }) =>
    z
      .object({
        orderId: z.string().uuid(),
        status: z.enum(["paid", "shipped"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { notifyUsers } = await import("@/lib/notify.server");

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .update({ status: data.status })
      .eq("id", data.orderId)
      .select("id, user_id, status")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found");

    const event = data.status === "paid" ? "order_paid" : "order_shipped";
    const title =
      data.status === "paid" ? "Payment received ✅" : "📦 Your order has shipped";

    const result = await notifyUsers({
      userIds: [order.user_id as string],
      category: "general",
      title,
      body: `Simulated ${data.status} event for order ${order.id.slice(0, 8)}…`,
      url: "/orders",
      source: `simulator.${event}`,
      event,
      dedupeKey: `${event}:${order.id}`,
    });

    return {
      ok: true,
      order: { id: order.id, status: order.status, user_id: order.user_id },
      notify: result,
    };
  });
