import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import {
  calculateStoreAnalyticsRevenue,
  getStoreAnalyticsMoneyScopeError,
  getStoreAnalyticsRefundUnknownMessage,
  readStoreAnalyticsOrderItemRows,
  readStoreAnalyticsPaymentRows,
  readStoreAnalyticsPages,
  readStoreAnalyticsRefundRows,
  type StoreAnalyticsBatchPageReader,
  type StoreAnalyticsOrder,
} from "@/lib/store-analytics-revenue";
import { readStoreAnalyticsRegisteredEmails } from "@/lib/store-analytics-registered-emails";
import { readStoreAnalyticsMoneyEvents } from "@/lib/store-analytics-money-events";

const TOOL_NAME = "admin_get_store_analytics";

let mcpAuthEmailCache: { expiresAt: number; emails: Set<string> } | null = null;
async function getCachedRegisteredEmails(sb: any): Promise<Set<string>> {
  const now = Date.now();
  if (mcpAuthEmailCache && mcpAuthEmailCache.expiresAt > now) {
    return mcpAuthEmailCache.emails;
  }
  const emails = await readStoreAnalyticsRegisteredEmails((page, perPage) =>
    sb.auth.admin.listUsers({ page, perPage }),
  );
  mcpAuthEmailCache = { expiresAt: now + 5 * 60_000, emails };
  return emails;
}

const rawInputShape = {
  time_range: z.enum(["24h", "7d", "30d", "all"]).default("7d"),
};

function calcDeltaPct(curr: number, prev: number | null): number | null {
  if (prev === null) return null;
  if (prev === 0) return curr > 0 ? 100 : 0;
  return Math.round(((curr - prev) / prev) * 1000) / 10;
}

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: store analytics (read-only live SQL)",
  description:
    "Admin only. Computes server-backed live SQL analytics matching getStoreAnalytics, with live funnel and separate preview_funnel rather than mixing preview with real-store conversions. Gross GMV includes verified captured amounts for fully refunded orders; net GMV subtracts provider-confirmed refund ledger amounts once. Incomplete legacy refund evidence returns an error instead of an estimated amount. Includes AOV, UPT, previous-period deltas, funnel counts, top products, low stock, and guest-to-registered counts for 24h/7d/30d/all. Important: checkout_start is a validated server-created order, NOT a checkout page visit; reached-checkout sessions are not measured by this tool. Strictly read-only; no confirm_token required.",
  inputSchema: rawInputShape,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input: unknown, ctx) => {
    const strictValidator = z.object(rawInputShape).strict();
    const parsed = strictValidator.safeParse(input);
    if (!parsed.success) {
      return errorResult(
        `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")} — check parameters`,
        "invalid_input",
      );
    }
    const val = parsed.data;

    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const sb = supabaseServiceRole();
    const now = new Date();
    let currentSince: Date;
    let prevSince: Date | null = null;
    let prevUntil: Date | null = null;

    if (val.time_range === "24h") {
      currentSince = new Date(now.getTime() - 24 * 3600_000);
      prevSince = new Date(now.getTime() - 48 * 3600_000);
      prevUntil = currentSince;
    } else if (val.time_range === "7d") {
      currentSince = new Date(now.getTime() - 7 * 86400_000);
      prevSince = new Date(now.getTime() - 14 * 86400_000);
      prevUntil = currentSince;
    } else if (val.time_range === "30d") {
      currentSince = new Date(now.getTime() - 30 * 86400_000);
      prevSince = new Date(now.getTime() - 60 * 86400_000);
      prevUntil = currentSince;
    } else {
      currentSince = new Date(0);
      prevSince = null;
      prevUntil = null;
    }

    const querySince = prevSince ? prevSince.toISOString() : currentSince.toISOString();

    // 1. Query live orders
    const allOrdersRead = await readStoreAnalyticsPages<StoreAnalyticsOrder>(
      (from, to) => {
        let query = sb
          .from("orders")
          .select("id, status, total_cents, currency, created_at, payment_mode, guest_email, user_id", {
            count: "exact",
          })
          .or("payment_mode.is.null,payment_mode.neq.sandbox");

        if (val.time_range !== "all") {
          query = query.gte("created_at", querySince);
        }

        return query
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
      },
      (order) => order.id,
    );
    if (allOrdersRead.error) {
      return errorResult(
        `Could not read orders: ${allOrdersRead.error.message} — retry once`,
        "analytics_read_failed",
      );
    }

    const allOrders = allOrdersRead.data ?? [];
    let currentOrders = allOrders.filter(
      (order) => new Date(order.created_at).getTime() >= currentSince.getTime(),
    );
    let prevOrders =
      prevSince && prevUntil
        ? allOrders.filter(
            (order) =>
              new Date(order.created_at).getTime() >= prevSince!.getTime() &&
              new Date(order.created_at).getTime() < prevUntil!.getTime(),
          )
        : [];

    const refundOrderIds = Array.from(
      new Set(
        [...currentOrders, ...prevOrders]
          .filter((order) => order.payment_mode !== "free" && order.payment_mode !== "sandbox")
          .map((order) => order.id)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const readRefundPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await sb
        .from("refund_requests")
        .select("id, order_id, status, amount_cents, provider_ref, idempotency_key", { count: "exact" })
        .in("order_id", batch)
        .order("id", { ascending: true })
        .range(from, to);
    const readPaymentPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await sb
        .from("payments")
        .select("id, order_id, status, amount_cents, currency, created_at", { count: "exact" })
        .in("order_id", batch)
        .in("status", ["succeeded", "refunded"])
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
    const [refundLedgerRes, capturedPaymentsRes] = await Promise.all([
      readStoreAnalyticsRefundRows(refundOrderIds, readRefundPage),
      readStoreAnalyticsPaymentRows(refundOrderIds, readPaymentPage),
    ]);
    if (refundLedgerRes.error) {
      return errorResult(
        `Could not read refund ledger: ${refundLedgerRes.error.message} — retry once`,
        "analytics_read_failed",
      );
    }
    if (capturedPaymentsRes.error) {
      return errorResult(
        `Could not read captured payments: ${capturedPaymentsRes.error.message} — retry once`,
        "analytics_read_failed",
      );
    }

    const moneyScopeError = getStoreAnalyticsMoneyScopeError(
      [...currentOrders, ...prevOrders], refundLedgerRes.data ?? [], capturedPaymentsRes.data ?? [],
    );
    if (moneyScopeError) return errorResult(moneyScopeError, "analytics_unverified_money_scope");
    const knownMode = (order: StoreAnalyticsOrder) => order.payment_mode === "live" || order.payment_mode === "free";
    const excludedUnknownModeOrders = currentOrders.filter(order => !knownMode(order)).length;
    currentOrders = currentOrders.filter(knownMode);
    prevOrders = prevOrders.filter(knownMode);
    const revenue = calculateStoreAnalyticsRevenue(
      currentOrders,
      prevOrders,
      refundLedgerRes.data ?? [],
      capturedPaymentsRes.data ?? [],
    );
    const refundUnknownMessage = getStoreAnalyticsRefundUnknownMessage(revenue);
    if (refundUnknownMessage) {
      return errorResult(refundUnknownMessage, "analytics_unverified_refunds");
    }

    const {
      currentRevenueOrders,
      prevRevenueOrders,
      currentPaidGmv,
      prevPaidGmv,
      currentGmv,
      prevGmv,
      currentRefundCents,
      prevRefundCents,
      currentNetGmv,
      prevNetGmv,
    } = revenue;

    const currentAov = currentRevenueOrders.length
      ? Math.round(currentPaidGmv / currentRevenueOrders.length)
      : 0;
    const prevAov = prevRevenueOrders.length
      ? Math.round(prevPaidGmv / prevRevenueOrders.length)
      : 0;

    // 2. Query order_items for UPT and Top Products
    const currentPaidOrderIds = currentRevenueOrders.map((o: any) => o.id).filter(Boolean);
    const prevPaidOrderIds = prevRevenueOrders.map((o: any) => o.id).filter(Boolean);
    const allPaidOrderIds = Array.from(new Set([...currentPaidOrderIds, ...prevPaidOrderIds]));

    const readOrderItemPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await sb
        .from("order_items")
        .select("id, order_id, product_title, quantity, unit_price_cents", { count: "exact" })
        .in("order_id", batch)
        .order("order_id", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
    const [paidItemsRes, lowStockRes] = await Promise.all([
      readStoreAnalyticsOrderItemRows(allPaidOrderIds, readOrderItemPage),
      sb
        .from("product_variants")
        .select("sku, stock, products(title)")
        .lte("stock", 3)
        .order("stock", { ascending: true })
        .limit(20),
    ]);
    if (paidItemsRes.error) {
      return errorResult(
        `Could not read paid order items: ${paidItemsRes.error.message} — retry once`,
        "analytics_read_failed",
      );
    }
    if (lowStockRes.error) {
      return errorResult(
        `Could not read low-stock products: ${lowStockRes.error.message} — retry once`,
        "analytics_read_failed",
      );
    }

    const currentOrderIdsSet = new Set(currentPaidOrderIds);
    const prevOrderIdsSet = new Set(prevPaidOrderIds);

    const currentItems = (paidItemsRes.data ?? []).filter((it: any) =>
      currentOrderIdsSet.has(it.order_id),
    );
    const prevItems = (paidItemsRes.data ?? []).filter((it: any) =>
      prevOrderIdsSet.has(it.order_id),
    );

    const currentUnitsSold = currentItems.reduce((n: number, it: any) => n + (it.quantity ?? 0), 0);
    const prevUnitsSold = prevItems.reduce((n: number, it: any) => n + (it.quantity ?? 0), 0);

    const currentUpt = currentRevenueOrders.length
      ? Math.round((currentUnitsSold / currentRevenueOrders.length) * 10) / 10
      : 0;
    const prevUpt = prevRevenueOrders.length
      ? Math.round((prevUnitsSold / prevRevenueOrders.length) * 10) / 10
      : 0;

    const productTotals = new Map<string, { units: number; revenue_cents: number }>();
    for (const it of currentItems) {
      const key = String((it as any).product_title ?? "Item");
      const row = productTotals.get(key) ?? { units: 0, revenue_cents: 0 };
      row.units += (it as any).quantity ?? 0;
      row.revenue_cents += ((it as any).quantity ?? 0) * ((it as any).unit_price_cents ?? 0);
      productTotals.set(key, row);
    }
    const topProducts = [...productTotals.entries()]
      .map(([title, v]) => ({ title, ...v }))
      .sort((a, b) => b.revenue_cents - a.revenue_cents)
      .slice(0, 10);

    // 3. Deltas
    const deltas = {
      gmv_pct: calcDeltaPct(currentGmv, prevSince ? prevGmv : null),
      net_gmv_pct: calcDeltaPct(currentNetGmv, prevSince ? prevNetGmv : null),
      orders_pct: calcDeltaPct(currentRevenueOrders.length, prevSince ? prevRevenueOrders.length : null),
      aov_pct: calcDeltaPct(currentAov, prevSince ? prevAov : null),
      upt_pct: calcDeltaPct(currentUpt, prevSince ? prevUpt : null),
    };

    // 4. Funnel counts from analytics_events
    const eventNames = [
      "store_view",
      "product_view",
      "cart_add",
      "checkout_start",
      "payment_success",
      "payment_failure",
    ];
    type StoreAnalyticsFunnelEvent = {
      id: string;
      name: string;
      created_at: string;
      props?: { mode?: string } | null;
    };
    const eventsRead = await readStoreAnalyticsPages<StoreAnalyticsFunnelEvent>(
      (from, to) => {
        let query = sb
          .from("analytics_events")
          .select("id, name, created_at, props", { count: "exact" })
          .in("name", eventNames);
        if (val.time_range !== "all") {
          query = query.gte("created_at", currentSince.toISOString());
        }
        return query
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to);
      },
      (event) => event.id,
    );
    if (eventsRead.error) {
      return errorResult(
        "Could not read store funnel events — retry once",
        "analytics_read_failed",
      );
    }
    const rawEvents = eventsRead.data ?? [];
    const funnelCounts: Record<string, number> = {};
    const previewFunnelCounts: Record<string, number> = {};
    for (const n of eventNames) {
      funnelCounts[n] = 0;
      previewFunnelCounts[n] = 0;
    }
    for (const ev of rawEvents) {
      const target = ev.props?.mode === "preview" ? previewFunnelCounts : funnelCounts;
      if (Object.prototype.hasOwnProperty.call(target, ev.name)) target[ev.name] += 1;
    }

    // Browser analytics provide views and cart additions only; checkout and
    // payment outcomes come from the same authoritative server ledger as the UI.
    const moneyRead = await readStoreAnalyticsMoneyEvents(
      sb,
      val.time_range === "all" ? null : currentSince.toISOString(),
    );
    if (moneyRead.error) {
      return errorResult(
        "Could not read server checkout/payment events — retry once",
        "analytics_read_failed",
      );
    }
    for (const name of ["checkout_start", "payment_success", "payment_failure"]) {
      funnelCounts[name] = 0;
      previewFunnelCounts[name] = 0;
    }
    for (const event of moneyRead.data ?? []) {
      if (new Date(event.created_at).getTime() >= currentSince.getTime()) {
        const target = event.mode === "preview" ? previewFunnelCounts : funnelCounts;
        target[event.event] += 1;
      }
    }

    // 5. Guest to registered count (emails live in auth.users, never public.profiles)
    const guestOrders = currentOrders.filter((o: any) => !o.user_id && o.guest_email);
    const uniqueGuestEmails = new Set(
      guestOrders.map((o: any) => String(o.guest_email).trim().toLowerCase()).filter(Boolean),
    );
    let registeredCount: number | null = 0;
    let guestRegistrationState: "available" | "unavailable" = "available";
    if (uniqueGuestEmails.size > 0) {
      try {
        const regEmails = await getCachedRegisteredEmails(sb);
        let count = 0;
        for (const ge of uniqueGuestEmails) {
          if (regEmails.has(ge)) count++;
        }
        registeredCount = count;
      } catch {
        guestRegistrationState = "unavailable";
        registeredCount = null;
      }
    }
    const conversionPct =
      registeredCount !== null && uniqueGuestEmails.size > 0
        ? Math.round((registeredCount / uniqueGuestEmails.size) * 1000) / 10
        : registeredCount === null
          ? null
          : 0;
    const abandonedCount = currentOrders.filter(
      (o: any) => o.status === "abandoned" || o.status === "failed",
    ).length;

    return jsonResult(
      {
        range: val.time_range,
        time_range: val.time_range,
        currency: "MYR",
        excluded_unknown_mode_orders: excludedUnknownModeOrders,
        revenue_cents: currentGmv,
        paid_orders: currentRevenueOrders.length,
        aov_cents: currentAov,
        abandoned_orders: abandonedCount,
        metrics: {
          gmv_cents: currentGmv,
          net_gmv_cents: currentNetGmv,
          refund_cents: currentRefundCents,
          aov_cents: currentAov,
          units_per_transaction: currentUpt,
          paid_orders_count: currentRevenueOrders.length,
          units_sold: currentUnitsSold,
        },
        deltas,
        funnel: {
          store_view: funnelCounts.store_view,
          product_view: funnelCounts.product_view,
          cart_add: funnelCounts.cart_add,
          checkout_start: funnelCounts.checkout_start,
          payment_success: funnelCounts.payment_success,
          payment_failure: funnelCounts.payment_failure,
          store_to_paid_pct:
            funnelCounts.store_view > 0
              ? Math.round((funnelCounts.payment_success / funnelCounts.store_view) * 1000) / 10
              : 0,
        },
        preview_funnel: {
          store_view: previewFunnelCounts.store_view,
          product_view: previewFunnelCounts.product_view,
          cart_add: previewFunnelCounts.cart_add,
          checkout_start: previewFunnelCounts.checkout_start,
          payment_success: previewFunnelCounts.payment_success,
          payment_failure: previewFunnelCounts.payment_failure,
          store_to_paid_pct:
            previewFunnelCounts.store_view > 0
              ? Math.round(
                  (previewFunnelCounts.payment_success / previewFunnelCounts.store_view) * 1000,
                ) / 10
              : 0,
        },
        top_products: topProducts,
        low_stock: (lowStockRes.data ?? []).map((v: any) => ({
          sku: v.sku,
          stock: v.stock,
          product_title: v.products?.title ?? "Unknown Product",
        })),
        guest_registered: {
          state: guestRegistrationState,
          unique_guest_emails: uniqueGuestEmails.size,
          registered_count: registeredCount,
          conversion_pct: conversionPct,
        },
      },
      "store_analytics",
    );
  },
});
