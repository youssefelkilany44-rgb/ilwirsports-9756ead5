import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  readStoreAnalyticsPages,
  readStoreAnalyticsRefundRows,
  readStoreAnalyticsPaymentRows,
} from "./store-analytics-revenue";
import { malaysiaWeekWindows, summarizeBrainFinance, type BrainOrder } from "./store-brain-finance";
const LIMIT = 10000;
// Order lifecycle labels, distinct from payments.status (succeeded/refunded).
const FINANCE_ORDER_STATUSES = ["paid", "packed", "shipped", "delivered", "refunded"] as const;
export async function readStoreBrainFinance(
  weeksAgo: number,
  db = supabaseAdmin,
  now = new Date(),
) {
  const window = malaysiaWeekWindows(weeksAgo, now);
  const unavailable = (reason: string) => ({
    state: "unavailable" as const,
    reason,
    window,
    rows: [],
    basis: "order_creation_cohort_as_of_read" as const,
    profitCents: null,
  });
  try {
    const orders = await readStoreAnalyticsPages<BrainOrder>(
      async (from, to) => {
        const r = await db
          .from("orders")
          .select("id,status,total_cents,created_at,payment_mode,currency,user_id", {
            count: "exact",
          })
          .in("status", [...FINANCE_ORDER_STATUSES])
          .or("payment_mode.is.null,payment_mode.eq.live")
          .gte("created_at", window.previousStart)
          .lt("created_at", window.end)
          .order("created_at")
          .order("id")
          .range(from, to);
        if ((r.count ?? 0) > LIMIT)
          return { data: null, error: { message: "report_limit" }, count: r.count };
        return { data: r.data as BrainOrder[] | null, error: r.error, count: r.count };
      },
      (o) => o.id,
    );
    if (orders.error || !orders.data) return unavailable("orders_read_incomplete");
    if (orders.data.some((o) => !Number.isFinite(Date.parse(o.created_at)))) {
      return unavailable("invalid_order_timestamp");
    }
    const current = orders.data.filter(
      (o) =>
        Date.parse(o.created_at) >= Date.parse(window.start) &&
        Date.parse(o.created_at) < Date.parse(window.end),
    );
    const previous = orders.data.filter(
      (o) =>
        Date.parse(o.created_at) >= Date.parse(window.previousStart) &&
        Date.parse(o.created_at) < Date.parse(window.previousEnd),
    );
    const ids = [
      ...new Set([...current, ...previous].map((o) => o.id).filter((id): id is string => !!id)),
    ];
    const [refunds, payments] = await Promise.all([
      readStoreAnalyticsRefundRows(
        ids,
        async (batch, from, to) =>
          await db
            .from("refund_requests")
            .select("id,order_id,status,amount_cents,provider_ref", { count: "exact" })
            .in("order_id", batch)
            .order("id")
            .range(from, to),
      ),
      readStoreAnalyticsPaymentRows(
        ids,
        async (batch, from, to) =>
          await db
            .from("payments")
            .select("id,order_id,status,amount_cents,created_at", { count: "exact" })
            .in("order_id", batch)
            .in("status", ["succeeded", "refunded"])
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .range(from, to),
      ),
    ]);
    if (refunds.error || payments.error || !refunds.data || !payments.data)
      return unavailable("payment_or_refund_read_incomplete");
    const rows = summarizeBrainFinance(current, previous, refunds.data, payments.data);
    return {
      state: rows.every((r) => r.state === "reconciled")
        ? ("reconciled" as const)
        : ("partial" as const),
      reason: null,
      window,
      rows,
      basis: "order_creation_cohort_as_of_read" as const,
      profitCents: null,
    };
  } catch {
    return unavailable("finance_source_unavailable");
  }
}
