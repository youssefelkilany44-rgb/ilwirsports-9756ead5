import { z } from "zod";
import { customerTrackingHref } from "@/lib/store/order-shipment-guard";
import { latestOrderPayment } from "@/lib/store/merchant-order-page";
import { readMerchantOrdersFiltered } from "@/lib/store/merchant-orders-query.server";
import type { StoreOpResult } from "@/lib/store-order-ops.server";
import { maskEmail, maskPhone } from "./tools/_mask";
import {
  orderId,
  orderListInputSchema,
  orderListRow,
  orderListSchema,
  timestamp,
  provider,
  paymentStatus,
  type OrderListInput,
} from "./order-read-contracts.server";
import {
  issueOrderPageCursor,
  readOrderPageCursor,
  type OrderPageScope,
} from "./order-page-cursor.server";

const childItem = z.object({ id: orderId, quantity: z.number().int().positive().safe() });
const childPayment = z.object({
  id: orderId,
  provider,
  status: paymentStatus,
  created_at: timestamp,
});
const fail = (code: string, message: string): StoreOpResult => ({ ok: false, code, message });

/** Projects the shared commerce authority; every caller must first verify the current store role. */
export async function readOrderList(
  actor: { userId: string; role: string },
  raw: OrderListInput,
): Promise<StoreOpResult> {
  try {
    const parsed = orderListInputSchema.safeParse(raw);
    if (!parsed.success)
      return fail(
        "invalid_input",
        "Invalid order filters or pagination. Use the published tool schema.",
      );
    const input = parsed.data;
    const scope: OrderPageScope = {
      actorId: actor.userId,
      role: actor.role,
      query: {
        status: input.status ?? null,
        paymentStatus: input.payment_status ?? null,
        since: input.since ?? null,
        search: input.q ?? "",
        category: input.category,
        paymentMode: input.payment_mode,
        limit: input.limit,
      },
    };
    const cursor = input.before === undefined ? null : readOrderPageCursor(input.before, scope);
    if (cursor && !cursor.ok)
      return fail(
        cursor.code,
        "Order continuation is invalid or expired. Restart without before using the same filters.",
      );
    if (cursor && input.offset !== 0)
      return fail("invalid_input", "Pass before or a legacy offset, not both.");
    const offset = cursor?.ok ? cursor.offset : input.offset;
    const page = await readMerchantOrdersFiltered(
      actor.userId,
      {
        status: input.status,
        paymentStatus: input.payment_status,
        since: input.since,
        search: input.q ?? "",
        category: input.category,
        paymentMode: input.payment_mode,
        limit: input.limit,
        offset,
      },
      { integrity: "mcp", ...(cursor?.ok ? { expectedSnapshot: cursor.snapshot } : {}) },
    );
    if (
      !("snapshot_fingerprint" in page) ||
      !("scanned_orders" in page) ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      page.offset !== offset ||
      page.limit !== input.limit ||
      page.rows.length > input.limit ||
      page.rows.length !== Math.min(input.limit, Math.max(0, page.total - offset)) ||
      typeof page.snapshot_fingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(page.snapshot_fingerprint) ||
      !Number.isSafeInteger(page.scanned_orders) ||
      page.scanned_orders < page.total
    ) {
      return fail(
        "read_incomplete",
        "Order evidence is incomplete. Narrow filters and restart; no partial orders returned.",
      );
    }
    if (offset > 0 && offset >= page.total)
      return fail("cursor_stale", "The order page no longer exists. Restart without pagination.");
    const ids = new Set<string>();
    const orders = page.rows.map((row) => {
      if (ids.has(row.id)) throw new Error("Duplicate order evidence");
      ids.add(row.id);
      const items = childItem.array().max(500).parse(row.order_items);
      const payments = childPayment.array().max(500).parse(row.payments);
      if (
        new Set(items.map((item) => item.id)).size !== items.length ||
        new Set(payments.map((payment) => payment.id)).size !== payments.length
      )
        throw new Error("Duplicate child evidence");
      const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
      const payment = latestOrderPayment(payments);
      return orderListRow.parse({
        id: row.id,
        created_at: row.created_at,
        status: row.status,
        total_cents: row.total_cents,
        currency: row.currency,
        item_count: quantity,
        line_count: items.length,
        quantity_count: quantity,
        order_family: row.order_family,
        classification_reason: row.classification_reason,
        customer: {
          name: row.shipping_name ?? null,
          email: maskEmail(row.guest_email),
          phone: maskPhone(row.shipping_phone),
          member: Boolean(row.user_id),
        },
        ship_to: {
          city: row.shipping_city ?? null,
          postcode: row.shipping_postcode ?? null,
          country: row.shipping_country ?? null,
        },
        fulfilment: {
          carrier: row.carrier ?? null,
          tracking_number: row.tracking_number ?? null,
          tracking_url: customerTrackingHref(row.tracking_url),
        },
        payment: payment ? { provider: payment.provider, status: payment.status } : null,
        payment_mode: row.payment_mode ?? null,
      });
    });
    const has_more = offset + orders.length < page.total;
    const next_before = has_more
      ? issueOrderPageCursor(scope, {
          offset: offset + orders.length,
          snapshot: page.snapshot_fingerprint,
        })
      : null;
    return {
      ok: true,
      data: orderListSchema.parse({
        count: orders.length,
        total: page.total,
        offset,
        limit: input.limit,
        status_counts: page.status_counts,
        orders,
        scanned_orders: page.scanned_orders,
        scope:
          "same source-based merchant classification and filters as admin; bounded complete operational read",
        search_note: input.q ? "Search uses the shared merchant order search fields." : null,
        has_more,
        next_before,
        payment_basis: "latest_recorded_payment_not_verified_capture",
        note: "Operational read, not an atomic financial snapshot. Continue with next_before and unchanged filters; continuations expire after 15 minutes and reject a changed dataset or permission context. item_count is a compatibility alias for quantity_count; line_count counts distinct lines. Missing recorded payment is null, never confirmed capture.",
      }),
    };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "forbidden") return fail("forbidden", "Order category is outside the authorized store scope.");
    if (code === "read_stale" || code === "cursor_stale")
      return fail(
        "cursor_stale",
        "Orders changed since the previous page. Restart without before.",
      );
    if (code === "read_incomplete")
      return fail(
        "read_incomplete",
        "Order evidence is incomplete or exceeds the safe scan. Narrow filters and restart.",
      );
    return fail("read_failed", "Could not verify the order list. Narrow filters and retry.");
  }
}
