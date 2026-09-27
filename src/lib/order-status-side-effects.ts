/**
 * Order-status side effects, extracted from `updateOrderStatus`
 * (`src/lib/admin.functions.ts`) so the S-A02 chain
 * `paid -> packed -> shipped -> delivered` is provable WITHOUT a database:
 * every hop must write a `store_audit_log` row naming the actor AND notify
 * the customer. Pure transport-injected logic — the caller supplies an
 * admin-like client; tests supply a fake that records every write.
 *
 * Failure policy (unchanged from the handler this was extracted from):
 *  - the audit row is the record of truth: its failure is captured loudly
 *    (`console.error` + `auditWriteOk: false`) but never blocks the status
 *    change itself;
 *  - customer notifications are best-effort and never throw: a failed push
 *    must not roll back a fulfilment step the packer already did.
 *  - guest orders (`userId` null) get the audit row only — there is no
 *    in-app identity to notify; the email leg lives in the webhook path.
 */

export interface OrderStatusAdminLike {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  };
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string } | null }>;
}

export interface OrderStatusHop {
  orderId: string;
  actorId: string;
  prevStatus: string | null;
  prevTrackingNumber: string | null;
  nextStatus: string;
  /** Tracking number being saved on THIS hop (undefined when untouched). */
  trackingNumber?: string;
  /** Null for guest orders. */
  userId: string | null;
}

export interface OrderStatusSideEffects {
  auditWriteOk: boolean;
  /** A new notification-history row was accepted, not device receipt. */
  notified: boolean;
}

const TITLE_BY_STATUS: Record<string, string> = {
  paid: "Payment received ✅",
  packed: "📦 Your order is packed",
  shipped: "🚚 Your order has shipped",
  delivered: "🎉 Your order was delivered",
  cancelled: "Order cancelled",
  refunded: "Refund processed",
  refund_requested: "Refund requested",
};

export function orderStatusTitle(status: string): string {
  return TITLE_BY_STATUS[status] ?? `Order ${status}`;
}

export async function recordOrderStatusSideEffects(
  admin: OrderStatusAdminLike,
  hop: OrderStatusHop,
): Promise<OrderStatusSideEffects> {
  const { error: auditError } = await admin.from("store_audit_log").insert({
    actor: hop.actorId,
    action: "order_status_change",
    entity: "order",
    entity_id: hop.orderId,
    before: { status: hop.prevStatus, tracking_number: hop.prevTrackingNumber },
    after: {
      status: hop.nextStatus,
      tracking_number: hop.trackingNumber ?? hop.prevTrackingNumber,
      at: new Date().toISOString(),
    },
  });
  const auditWriteOk = !auditError;
  if (auditError) {
    // S-A01: the next "Something went wrong" must leave a server-side trail.
    console.error("[order-status] audit insert failed", auditError.message);
  }

  let notified = false;
  if (hop.userId) {
    if (hop.nextStatus === "shipped" && hop.trackingNumber) {
      try {
        const { error } = await admin.rpc("post_order_support_message", {
          _user_id: hop.userId,
          _order_id: hop.orderId,
          _body: `tracking number ${hop.trackingNumber}`,
        });
        if (error) console.error("Non-fatal: post_order_support_message failed", error.message);
      } catch (rpcErr) {
        console.error("Non-fatal: post_order_support_message failed", rpcErr);
      }
    }

    try {
      const { error } = await admin.rpc("create_notification", {
        _user_id: hop.userId,
        _type: "order_update",
        _title: `Order ${hop.nextStatus}`,
        _body:
          hop.nextStatus === "shipped" && hop.trackingNumber
            ? `Your order has shipped. Tracking: ${hop.trackingNumber}`
            : `Your order status was updated to ${hop.nextStatus}.`,
        _link: "/orders",
      });
      if (error) console.error("Non-fatal: create_notification failed", error);
    } catch (rpcErr) {
      console.error("Non-fatal: create_notification failed", rpcErr);
    }

    try {
      const { notifyUsers } = await import("@/lib/notify.server");
      const prefix = hop.nextStatus === "paid" || hop.nextStatus === "shipped"
        ? `order_${hop.nextStatus}`
        : `order_status_${hop.nextStatus}`;
      const result = await notifyUsers({
        userIds: [hop.userId],
        category: "general",
        title: orderStatusTitle(hop.nextStatus),
        body:
          hop.nextStatus === "shipped" && hop.trackingNumber
            ? `Tracking number: ${hop.trackingNumber}`
            : `Your order status was updated to ${hop.nextStatus}.`,
        url: "/orders",
        source: "admin.updateOrderStatus",
        event: hop.nextStatus === "paid" ? "order_paid" : hop.nextStatus === "shipped" ? "order_shipped" : undefined,
        dedupeKey: `${prefix}:${hop.orderId}`,
      });
      notified = result.history > 0;
      if (!result.ok) console.warn("[order-status] notify history was not accepted", hop.orderId);
    } catch (e) {
      console.warn("[order-status] notify failed", (e as Error).message);
    }
  }
  return { auditWriteOk, notified };
}
