/**
 * Dev-only HitPay webhook simulator.
 *
 * Lets an admin replay an `order_shipped` event against a sandbox order WITHOUT
 * requiring a real HitPay call (signed payload, public webhook URL, etc.).
 * Useful for verifying:
 *  - dedupeKey enforcement on `notification_history`
 *  - push vs email fallback selection per recipient
 *  - per-status notification copy
 *
 * Admin-only, and only on a dev/preview host: production, HitPay live mode, a
 * non-dev request host, or a missing admin role all refuse (see
 * `evaluateSimulatorAccess`). The `paid` transition is refused outright — the
 * simulator must never move an order to paid without a verified HitPay webhook.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { checkSimulatorTransition, evaluateSimulatorAccess } from "@/lib/simulator-gate";
import { orderPaymentMode } from "@/lib/payment-mode";

/**
 * The Host the request actually arrived on, read server-side.
 *
 * `Host` is authoritative on Cloudflare Workers, so it is preferred over
 * `x-forwarded-host` (which a client can set and thereby spoof a dev host).
 * The request URL is the fallback. Returns null when neither is available — the
 * gate treats that as "unknown" and refuses.
 */
function readRequestHost(): string | null {
  try {
    const request = getRequest();
    if (!request) return null;
    const host = request.headers.get("host");
    if (host && host.trim()) return host;
    try {
      return new URL(request.url).host || null;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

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

    // Server-resolved admin role. The simulator is admin-only.
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });

    // Gate FIRST: production/live mode, a non-dev request host, or a missing
    // role all refuse. An admin session is not a licence to fake a payment, and
    // the host check is authoritative even when NODE_ENV / PUBLIC_APP_ORIGIN are
    // absent (the Lovable-production case).
    const verdict = evaluateSimulatorAccess({
      isAdmin: Boolean(isAdmin),
      requestHost: readRequestHost(),
    });
    if (!verdict.allowed) throw new Error(verdict.reason);

    // The simulator must never fabricate a payment: `paid` is refused outright
    // so no order can be moved to paid without a verified HitPay webhook.
    const transition = checkSimulatorTransition(data.status);
    if (!transition.allowed) throw new Error(transition.reason);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { notifyUsers } = await import("@/lib/notify.server");

    // Second, independent guard: even on a preview box the database is shared
    // with real money. A live-stamped order is never simulator-movable.
    const { data: target } = await supabaseAdmin
      .from("orders")
      .select("id, payment_mode")
      .eq("id", data.orderId)
      .maybeSingle();
    if (!target) throw new Error("Order not found");
    if (orderPaymentMode(target as { payment_mode?: string | null }) === "live") {
      throw new Error(
        "SIMULATOR_REFUSED_LIVE_ORDER: this order was created with live payments and can only be moved by a verified HitPay webhook.",
      );
    }

    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .update({ status: data.status })
      .eq("id", data.orderId)
      .select("id, user_id, status")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found");

    const event = data.status === "paid" ? "order_paid" : "order_shipped";
    const title = data.status === "paid" ? "Payment received ✅" : "📦 Your order has shipped";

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
