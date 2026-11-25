import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import {
  isLiveOrder,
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
import {
  buildStoreAnalyticsFunnel,
  buildStoreAnalyticsMetrics,
  projectStoreAnalyticsFinance,
  storeAnalyticsRatio,
  type StoreAnalyticsFunnelEvent,
} from "@/lib/store-analytics-report";

const TOOL_NAME = "admin_get_store_analytics";

// PostgREST relationship shape depends on the database relationship metadata.
// Only a single identified product can label this variant; ambiguous joins stay unknown.
function lowStockProductTitle(value: unknown): string {
  const product = Array.isArray(value) ? (value.length === 1 ? value[0] : null) : value;
  if (
    !product ||
    typeof product !== "object" ||
    !("title" in product) ||
    typeof product.title !== "string" ||
    !product.title.trim()
  )
    return "Unknown Product";
  return product.title;
}

let mcpAuthEmailCache: { expiresAt: number; emails: Set<string> } | null = null;
async function getCachedRegisteredEmails(
  sb: ReturnType<typeof supabaseServiceRole>,
): Promise<Set<string>> {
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
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
};

export default defineTool({
  name: TOOL_NAME,
  title: "Admin: store analytics (read-only live SQL)",
  description:
    "Admin only. Computes server-backed live SQL analytics matching getStoreAnalytics, with live funnel and separate preview_funnel rather than mixing preview with real-store conversions. Gross GMV includes verified captured amounts for fully refunded orders; net GMV subtracts provider-confirmed refund ledger amounts once. Money is separated by currency; select currency when more than one is observed. Missing original mode/currency or incomplete capture/refund evidence makes that currency unavailable, never zero. Browser and server events are counted separately by live, preview/sandbox, free and unknown mode, with only server money events counted. A zero denominator or previous zero baseline returns null, not a fabricated percentage. Includes AOV, UPT, previous-period deltas, funnel counts, top products, low stock, and guest-to-registered counts for 24h/7d/30d/all. Important: checkout_start is a validated server-created order, NOT a checkout page visit; reached-checkout sessions are not measured by this tool. Strictly read-only; no confirm_token required.",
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
          .select(
            "id, status, total_cents, created_at, payment_mode, currency, guest_email, user_id",
            {
              count: "exact",
            },
          );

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
    const currentOrders = allOrders.filter(
      (order) =>
        new Date(order.created_at).getTime() >= currentSince.getTime() &&
        new Date(order.created_at).getTime() <= now.getTime(),
    );
    const prevOrders =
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
          .filter(isLiveOrder)
          .map((order) => order.id)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const readRefundPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await sb
        .from("refund_requests")
        .select("id, order_id, status, amount_cents, provider_ref", { count: "exact" })
        .in("order_id", batch)
        .order("id", { ascending: true })
        .range(from, to);
    const readPaymentPage: StoreAnalyticsBatchPageReader = async (batch, from, to) =>
      await sb
        .from("payments")
        .select("id, order_id, status, amount_cents, created_at", { count: "exact" })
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

    const projection = projectStoreAnalyticsFinance(
      currentOrders,
      prevOrders,
      refundLedgerRes.data ?? [],
      capturedPaymentsRes.data ?? [],
      val.currency,
    );
    const { finance, revenue } = projection;
    const reconciliationIssue = getStoreAnalyticsRefundUnknownMessage(revenue);
    if (reconciliationIssue)
      return errorResult(reconciliationIssue, "analytics_unverified_refunds");
    const { currentRevenueOrders, prevRevenueOrders } = revenue;

    // 2. Query order_items for UPT and Top Products
    const currentPaidOrderIds = currentRevenueOrders
      .map((order) => order.id)
      .filter((id): id is string => Boolean(id));
    const prevPaidOrderIds = prevRevenueOrders
      .map((order) => order.id)
      .filter((id): id is string => Boolean(id));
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
        .select("sku, stock, products!inner(title, preorder, product_kind, status, is_active)", {
          count: "exact",
        })
        .eq("products.product_kind", "physical")
        .eq("products.status", "published")
        .eq("products.is_active", true)
        .lte("stock", 3)
        .order("stock", { ascending: true })
        .order("sku", { ascending: true })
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

    const metrics = buildStoreAnalyticsMetrics(
      projection,
      paidItemsRes.data ?? [],
      prevSince !== null,
    );

    // 4. Funnel counts from analytics_events
    const eventNames = [
      "store_view",
      "product_view",
      "cart_add",
      "checkout_start",
      "payment_success",
      "payment_failure",
    ];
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
    const rawEvents = (eventsRead.data ?? []).filter(
      (event) => new Date(event.created_at) >= currentSince && new Date(event.created_at) <= now,
    );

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
    const moneyEvents = (moneyRead.data ?? []).filter(
      (event) => new Date(event.created_at) >= currentSince && new Date(event.created_at) <= now,
    );
    const eventReport = buildStoreAnalyticsFunnel(rawEvents, moneyEvents);

    // 5. Guest to registered count (emails live in auth.users, never public.profiles)
    const guestOrders = currentOrders.filter(
      (order) => isLiveOrder(order) && !order.user_id && order.guest_email,
    );
    const uniqueGuestEmails = new Set(
      guestOrders
        .map((order) => order.guest_email?.trim().toLowerCase())
        .filter((email): email is string => Boolean(email)),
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
    const conversionPct = storeAnalyticsRatio(registeredCount, uniqueGuestEmails.size);
    const abandonedCount = currentOrders.filter(
      (order) => isLiveOrder(order) && (order.status === "abandoned" || order.status === "failed"),
    ).length;

    return jsonResult(
      {
        range: val.time_range,
        time_range: val.time_range,
        finance,
        currency: finance.currency,
        revenue_cents: metrics.gmv_cents,
        paid_orders: metrics.paid_revenue_orders,
        aov_cents: metrics.aov_cents,
        abandoned_orders: abandonedCount,
        metrics: { ...metrics, paid_orders_count: metrics.paid_revenue_orders },
        deltas: metrics.deltas,
        funnel: eventReport.funnel.live,
        preview_funnel: eventReport.funnel.preview,
        free_funnel: eventReport.funnel.free,
        unknown_funnel: eventReport.funnel.unknown,
        guest_vs_authed_by_mode: eventReport.guest_vs_authed,
        top_products: metrics.top_products,
        low_stock_total: typeof lowStockRes.count === "number" ? lowStockRes.count : null,
        low_stock: (lowStockRes.data ?? []).map((v) => ({
          sku: v.sku,
          stock: v.stock,
          product_title: lowStockProductTitle(v.products),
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
