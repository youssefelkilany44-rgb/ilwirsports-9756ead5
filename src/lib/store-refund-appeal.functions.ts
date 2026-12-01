/**
 * R166 — Customer & Guest Return / Refund Appeal ServerFn.
 *
 * Strictly submits a structured refund appeal (`orders.status -> 'refund_requested'`).
 * NEVER touches HitPay `/v1/refund` or `executeRefundOrder` — actual money
 * refunds remain strictly restricted to admin / store_manager inside `/admin/orders/$id`.
 *
 * Enforces physical vs digital/instant rules:
 * - Redeemed digital downloads (`product_download_events`), activated XP boosts,
 *   and competition entries are non-refundable once delivered/activated.
 * - Eligible physical orders transition to `refund_requested` and alert admins.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const AppealSchema = z.object({
  order_id: z.string().uuid(),
  guest_token: z.string().uuid().optional().nullable(),
  reason_category: z.enum(["damaged", "wrong_item", "wrong_size", "not_received", "billing_duplicate", "other"]),
  details: z.string().trim().min(5, "Please briefly describe the issue (at least 5 characters)").max(1000),
});

export const submitStoreRefundAppeal = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof AppealSchema>) => AppealSchema.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { supabaseAdmin }] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("@/integrations/supabase/client.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");

    const req = getRequest();
    let authedUserId: string | null = null;
    try {
      const authHeader = req?.headers?.get("authorization") ?? "";
      const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (bearer) {
        const { data: u } = await supabaseAdmin.auth.getUser(bearer);
        authedUserId = u?.user?.id ?? null;
      }
    } catch {
      authedUserId = null;
    }

    if (!authedUserId && !data.guest_token) {
      throw new Error("Please sign in or open your verified receipt link to request a refund.");
    }

    const { data: order, error: orderErr } = await (supabaseAdmin as any)
      .from("orders")
      .select("id, user_id, guest_token, guest_expires_at, status, notes, total_cents, currency, commerce_quote, created_at")
      .eq("id", data.order_id)
      .maybeSingle();

    if (orderErr || !order) throw new Error("Order not found.");

    const ownerMatch = authedUserId && order.user_id === authedUserId;
    const guestMatch =
      data.guest_token &&
      order.guest_token === data.guest_token &&
      (!order.guest_expires_at || new Date(order.guest_expires_at).getTime() >= Date.now());

    if (!ownerMatch && !guestMatch) {
      throw new Error("You do not have permission to submit a refund appeal for this order.");
    }

    const currentStatus = String(order.status ?? "");
    if (currentStatus === "refund_requested") {
      return { ok: true as const, alreadyRequested: true, status: "refund_requested" as const };
    }
    if (!["paid", "packed", "shipped", "delivered"].includes(currentStatus)) {
      throw new Error(`Orders with status "${currentStatus}" are not eligible for a refund appeal.`);
    }

    // Physical vs digital/instant eligibility check (billing_duplicate always allowed for review)
    if (data.reason_category !== "billing_duplicate") {
      const lines = Array.isArray(order.commerce_quote?.lines) ? order.commerce_quote.lines : [];
      const hasDigitalOrInstant = lines.some((l: any) => {
        const kind = String(l?.product_kind ?? l?.fulfilment_type ?? "").toLowerCase();
        return kind.includes("digital") || kind.includes("boost") || kind.includes("competition") || kind.includes("entry");
      });
      if (hasDigitalOrInstant) {
        // Check if digital download was already redeemed
        const { count: dlCount } = await (supabaseAdmin as any)
          .from("product_download_events")
          .select("id", { count: "exact", head: true })
          .eq("order_id", order.id);
        const allDigitalOrInstant = lines.length > 0 && lines.every((l: any) => {
          const kind = String(l?.product_kind ?? l?.fulfilment_type ?? "").toLowerCase();
          return kind.includes("digital") || kind.includes("boost") || kind.includes("competition") || kind.includes("entry");
        });
        if ((dlCount ?? 0) > 0 || allDigitalOrInstant) {
          throw new Error(
            "Digital downloads, XP boosts, and competition entries are non-refundable once delivered or activated. For duplicate charges, choose 'Billing duplicate' or contact support.",
          );
        }
      }
    }

    const appealStamp = `[REFUND APPEAL ${new Date().toISOString()}] (${data.reason_category}) ${data.details}`;
    const nextNotes = order.notes ? `${order.notes}\n${appealStamp}` : appealStamp;

    const { error: updErr } = await (supabaseAdmin as any)
      .from("orders")
      .update({ status: "refund_requested", notes: nextNotes })
      .eq("id", order.id)
      .in("status", ["paid", "packed", "shipped", "delivered"]);

    if (updErr) throw new Error(updErr.message);

    // Best-effort audit log entry for staff visibility
    try {
      await (supabaseAdmin as any).from("store_audit_log").insert({
        entity_type: "order",
        entity_id: order.id,
        action: "customer_refund_appeal_submitted",
        actor_id: authedUserId,
        details: {
          reason_category: data.reason_category,
          is_guest: !authedUserId,
        },
      });
    } catch {
      // non-fatal
    }

    return { ok: true as const, alreadyRequested: false, status: "refund_requested" as const };
  });
