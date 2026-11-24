/**
 * Store Brain — admin-only weekly insights.
 *
 * Reads only existing first-party data:
 *   - products (catalog health)
 *   - orders + order_items (revenue, AOV, top products)
 *   - store_events (server-decisive money-path funnel)
 *   - analytics_events (views + add-to-cart, best-effort)
 *   - wishlists (latent demand)
 *   - store feed loader (skipped-product issues)
 *
 * Returns plain DTOs consumed by /admin/store/brain. No auto-actions;
 * suggested experiments are drafts for human review.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
async function assertAdmin(supabase: any, userId: string) {
  const { data,error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if(error)throw new Error("role_check_failed");
  if (data!==true) { const r=await supabase.rpc("has_role",{_user_id:userId,_role:"super_admin"}); if(r.error||r.data!==true)throw new Error("Forbidden"); }
}

type ProductLine = {
  id: string;
  slug: string | null;
  title: string;
  units: number;
  revenueCents: number;
};

type PaidOrderRow = {
  payment_mode?: string | null;
  order_items?: Array<{
    product_id?: string | null;
    product_title?: string | null;
    quantity?: number | null;
    unit_price_cents?: number | null;
  }> | null;
};

/**
 * T032 — aggregate paid orders into per-product units and revenue.
 *
 * A free claim (`payment_mode='free'`) is a real order whose units count as
 * sold, but whose cents are NOT revenue (the free rail charges MYR 0). So free
 * lines contribute to `units` and never to `revenueCents`. Pure + exported so
 * the units-vs-revenue invariant is provable without a live database.
 */
export function aggregateProductLines(orders: PaidOrderRow[]): Map<string, ProductLine> {
  const productAgg = new Map<string, ProductLine>();
  for (const order of orders) {
    const free = String(order.payment_mode ?? "").trim().toLowerCase() === "free";
    for (const item of order.order_items ?? []) {
      const pid = (item.product_id as string) ?? `title:${item.product_title}`;
      const cur = productAgg.get(pid) ?? {
        id: pid,
        slug: null,
        title: item.product_title ?? "Untitled",
        units: 0,
        revenueCents: 0,
      };
      const qty = (item.quantity as number) ?? 0;
      cur.units += qty;
      if (!free) cur.revenueCents += qty * ((item.unit_price_cents as number) ?? 0);
      productAgg.set(pid, cur);
    }
  }
  return productAgg;
}

export const getStoreBrainInsights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { weeksAgo?: number } | undefined) => ({
    weeksAgo: Math.max(0, Math.min(3, Math.floor(data?.weeksAgo ?? 0))),
  }))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const {readStoreBrainInsights}=await import("@/lib/store-brain-insights.server");
    return readStoreBrainInsights(data.weeksAgo);
  });
