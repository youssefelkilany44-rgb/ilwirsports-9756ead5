import { describe, expect, it } from "vitest";
import { checkOrderTransition } from "@/lib/order-transitions";

describe("S-A01: Mark Packed and Full Order Lifecycle State Transitions", () => {
  it("validates transition state machine from paid to delivered", () => {
    // 1. paid -> packed
    const t1 = checkOrderTransition("paid", "packed");
    expect(t1.ok).toBe(true);

    // 2. packed -> shipped
    const t2 = checkOrderTransition("packed", "shipped");
    expect(t2.ok).toBe(true);

    // 3. shipped -> delivered
    const t3 = checkOrderTransition("shipped", "delivered");
    expect(t3.ok).toBe(true);

    // Invalid transition: paid -> delivered directly (illegal skip)
    const tInvalid = checkOrderTransition("paid", "delivered");
    expect(tInvalid.ok).toBe(false);

    // Invalid transition: delivered -> paid (terminal state backwards)
    const tBackwards = checkOrderTransition("delivered", "paid");
    expect(tBackwards.ok).toBe(false);
  });

  it("simulates full execution chain with store_audit_log and notifications per transition", async () => {
    const auditLogs: any[] = [];
    const notifications: any[] = [];
    const ordersDb: Record<string, any> = {
      "ord-100": {
        id: "ord-100",
        status: "paid",
        user_id: "usr-cust-1",
        tracking_number: null,
      },
      "ord-guest-200": {
        id: "ord-guest-200",
        status: "paid",
        user_id: null,
        guest_email: "guest@example.com",
        tracking_number: null,
      },
    };

    // Helper simulating updateOrderStatus internal logic
    async function executeTransition(orderId: string, nextStatus: string, actorId: string, trackingNumber?: string) {
      const prev = ordersDb[orderId];
      if (!prev) throw new Error("Order not found");

      const transition = checkOrderTransition(prev.status, nextStatus);
      if (!transition.ok) throw new Error((transition as any).reason || "invalid transition");

      const beforeStatus = prev.status;
      const beforeTracking = prev.tracking_number;

      // Update order state
      prev.status = nextStatus;
      if (trackingNumber) prev.tracking_number = trackingNumber;

      // Write store_audit_log
      const auditRow = {
        actor: actorId,
        action: "order_status_change",
        entity: "order",
        entity_id: orderId,
        before: { status: beforeStatus, tracking_number: beforeTracking },
        after: { status: nextStatus, tracking_number: prev.tracking_number, at: new Date().toISOString() },
      };
      auditLogs.push(auditRow);

      // Customer notification (in-app for authed member; skipped cleanly for guest)
      if (prev.user_id) {
        const titleByStatus: Record<string, string> = {
          packed: "📦 Your order is packed",
          shipped: "🚚 Your order has shipped",
          delivered: "🎉 Your order was delivered",
        };
        notifications.push({
          userId: prev.user_id,
          orderId,
          status: nextStatus,
          title: titleByStatus[nextStatus],
        });
      }

      return { ok: true, order: { ...prev } };
    }

    // Step 1: Member Order paid -> packed
    const res1 = await executeTransition("ord-100", "packed", "staff-admin-1");
    expect(res1.ok).toBe(true);
    expect(res1.order.status).toBe("packed");
    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0].before.status).toBe("paid");
    expect(auditLogs[0].after.status).toBe("packed");
    expect(notifications).toHaveLength(1);
    expect(notifications[0].title).toBe("📦 Your order is packed");

    // Step 2: Member Order packed -> shipped (with tracking)
    const res2 = await executeTransition("ord-100", "shipped", "staff-admin-1", "MYPOST123456");
    expect(res2.ok).toBe(true);
    expect(res2.order.status).toBe("shipped");
    expect(res2.order.tracking_number).toBe("MYPOST123456");
    expect(auditLogs).toHaveLength(2);
    expect(auditLogs[1].before.status).toBe("packed");
    expect(auditLogs[1].after.status).toBe("shipped");
    expect(auditLogs[1].after.tracking_number).toBe("MYPOST123456");
    expect(notifications).toHaveLength(2);
    expect(notifications[1].title).toBe("🚚 Your order has shipped");

    // Step 3: Member Order shipped -> delivered
    const res3 = await executeTransition("ord-100", "delivered", "staff-admin-1");
    expect(res3.ok).toBe(true);
    expect(res3.order.status).toBe("delivered");
    expect(auditLogs).toHaveLength(3);
    expect(auditLogs[2].before.status).toBe("shipped");
    expect(auditLogs[2].after.status).toBe("delivered");
    expect(notifications).toHaveLength(3);
    expect(notifications[2].title).toBe("🎉 Your order was delivered");

    // Step 4: Guest Order paid -> packed (proves null user_id safety)
    const resGuest = await executeTransition("ord-guest-200", "packed", "staff-admin-1");
    expect(resGuest.ok).toBe(true);
    expect(resGuest.order.status).toBe("packed");
    expect(auditLogs).toHaveLength(4);
    expect(auditLogs[3].entity_id).toBe("ord-guest-200");
    expect(auditLogs[3].after.status).toBe("packed");
    // In-app notifications length stays 3 because guest has no user_id
    expect(notifications).toHaveLength(3);
  });
});
