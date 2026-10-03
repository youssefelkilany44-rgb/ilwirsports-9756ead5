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
import { loadFeedItems } from "@/lib/store-feed.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

type Kpi = {
  views: number;
  addToCart: number;
  checkoutStarts: number;
  paidOrders: number;
  revenueCents: number;
  currency: string;
  aovCents: number | null;
  conversionRate: number | null; // paid / views
  cartConversion: number | null; // paid / add-to-cart
};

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

type WishlistDemand = {
  id: string;
  slug: string | null;
  title: string;
  saves: number;
};

type Experiment = {
  title: string;
  reason: string;
  expectedImpact: string;
  risk: "low" | "medium" | "high";
  featureFlagKey: string;
};

export const getStoreBrainInsights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { weeksAgo?: number } | undefined) => ({
    weeksAgo: Math.max(0, Math.min(3, Math.floor(data?.weeksAgo ?? 0))),
  }))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const weeksAgo = data.weeksAgo;
    const now = Date.now();
    const windowEnd = new Date(now - weeksAgo * 7 * 86400_000).toISOString();
    const since = new Date(now - (weeksAgo + 1) * 7 * 86400_000).toISOString();
    const prevSince = new Date(now - (weeksAgo + 2) * 7 * 86400_000).toISOString();

    // --- Money-path (server-decisive) --------------------------------------
    const { data: moneyEvents } = await supabaseAdmin
      .from("store_events")
      .select("event, mode, amount_cents, currency, created_at")
      .in("event", ["checkout_start", "payment_success"])
      .gte("created_at", since)
      .lt("created_at", windowEnd)
      .limit(20000);

    let checkoutStarts = 0;
    let paidOrders = 0;
    let revenueCents = 0;
    let currency = "MYR";
    for (const ev of (moneyEvents ?? []) as any[]) {
      if (ev.mode === "preview") continue;
      if (ev.event === "checkout_start") checkoutStarts += 1;
      if (ev.event === "payment_success") {
        paidOrders += 1;
        revenueCents += (ev.amount_cents as number) ?? 0;
        if (ev.currency) currency = ev.currency;
      }
    }

    // --- Views + add-to-cart (best-effort from analytics_events) -----------
    const { data: viewEvents } = await supabaseAdmin
      .from("analytics_events")
      .select("name, props, created_at")
      .in("name", ["product_view", "store_view", "cart_add"])
      .gte("created_at", since)
      .lt("created_at", windowEnd)
      .limit(20000);

    let views = 0;
    let addToCart = 0;
    for (const ev of (viewEvents ?? []) as any[]) {
      const mode = ev.props?.mode;
      if (mode === "preview") continue;
      if (ev.name === "product_view" || ev.name === "store_view") views += 1;
      else if (ev.name === "cart_add") addToCart += 1;
    }

    const aovCents = paidOrders > 0 ? Math.round(revenueCents / paidOrders) : null;
    const conversionRate = views > 0 ? paidOrders / views : null;
    const cartConversion = addToCart > 0 ? paidOrders / addToCart : null;

    const kpi: Kpi = {
      views,
      addToCart,
      checkoutStarts,
      paidOrders,
      revenueCents,
      currency,
      aovCents,
      conversionRate,
      cartConversion,
    };

    // --- Previous 7d for trend --------------------------------------------
    const { data: prevMoney } = await supabaseAdmin
      .from("store_events")
      .select("event, mode, amount_cents, created_at")
      .in("event", ["payment_success"])
      .gte("created_at", prevSince)
      .lt("created_at", since)
      .limit(20000);
    let prevRevenue = 0;
    let prevPaid = 0;
    for (const ev of (prevMoney ?? []) as any[]) {
      if (ev.mode === "preview") continue;
      prevPaid += 1;
      prevRevenue += (ev.amount_cents as number) ?? 0;
    }
    const revenueDeltaPct = prevRevenue > 0 ? (revenueCents - prevRevenue) / prevRevenue : null;

    // --- Top / low products from order_items ------------------------------
    const { data: paidOrderRows } = await supabaseAdmin
      .from("orders")
      .select(
        "id, status, currency, created_at, payment_mode, order_items(product_id, product_title, quantity, unit_price_cents)",
      )
      .eq("status", "paid")
      // SF09: sandbox orders never count as sales.
      .or("payment_mode.is.null,payment_mode.neq.sandbox")
      .gte("created_at", since)
      .lt("created_at", windowEnd)
      .limit(2000);

    // T032: free-claim units count; free-claim cents do not (see the helper).
    const productAgg = aggregateProductLines((paidOrderRows ?? []) as PaidOrderRow[]);

    // Attach slugs for known products
    const productIds = [...productAgg.keys()].filter((k) => !k.startsWith("title:"));
    if (productIds.length) {
      const { data: prodRows } = await supabaseAdmin
        .from("products")
        .select("id, slug, title")
        .in("id", productIds);
      for (const p of (prodRows ?? []) as any[]) {
        const entry = productAgg.get(p.id);
        if (entry) {
          entry.slug = p.slug ?? null;
          entry.title = p.title ?? entry.title;
        }
      }
    }
    const topProducts = [...productAgg.values()]
      .sort((a, b) => b.revenueCents - a.revenueCents)
      .slice(0, 5);

    // Low performers: active products with zero sales in the window
    const { data: activeProducts } = await supabaseAdmin
      .from("products")
      .select("id, slug, title, price_cents")
      .eq("is_active", true)
      .is("archived_at", null)
      .is("draft_of", null)
      .limit(500);
    const soldIds = new Set(productIds);
    const lowPerformers = (activeProducts ?? [])
      .filter((p: any) => !soldIds.has(p.id))
      .slice(0, 5)
      .map((p: any) => ({
        id: p.id,
        slug: p.slug ?? null,
        title: p.title,
        priceCents: p.price_cents ?? 0,
      }));

    // --- Wishlist demand ---------------------------------------------------
    const { data: wl } = await supabaseAdmin
      .from("wishlists")
      .select("product_id, products:product_id(title, slug)")
      .limit(5000);
    const wlAgg = new Map<string, WishlistDemand>();
    for (const w of (wl ?? []) as any[]) {
      if (!w.product_id) continue;
      const cur = wlAgg.get(w.product_id) ?? {
        id: w.product_id,
        slug: w.products?.slug ?? null,
        title: w.products?.title ?? "Untitled",
        saves: 0,
      };
      cur.saves += 1;
      wlAgg.set(w.product_id, cur);
    }
    const wishlistDemand = [...wlAgg.values()].sort((a, b) => b.saves - a.saves).slice(0, 5);

    // --- Feed / catalog issues --------------------------------------------
    let feedSkipped: Array<{ slug: string | null; title: string | null; reason: string }> = [];
    let feedIncluded = 0;
    try {
      const feed = await loadFeedItems();
      feedIncluded = feed.items.length;
      feedSkipped = feed.skipped.slice(0, 8).map((s) => ({
        slug: s.slug,
        title: s.title,
        reason: s.reason,
      }));
    } catch {
      // feed loader is best-effort here
    }

    // --- Sparsity heuristic -----------------------------------------------
    const dataIsLimited = views < 50 && checkoutStarts < 5 && paidOrders < 3 && addToCart < 10;

    // --- Suggested experiments (draft-only) -------------------------------
    const experiments: Experiment[] = [];

    if (wishlistDemand.length > 0 && wishlistDemand[0].saves >= 3) {
      const top = wishlistDemand[0];
      experiments.push({
        title: `Feature "${top.title}" on the storefront`,
        reason: `${top.saves} shoppers wishlisted it — real latent demand you're not surfacing.`,
        expectedImpact: "Higher product views and add-to-cart on the most-saved SKU.",
        risk: "low",
        featureFlagKey: "store_brain_feature_top_wishlist",
      });
    }

    if (cartConversion !== null && cartConversion < 0.15 && addToCart >= 10) {
      experiments.push({
        title: "Reduce checkout friction (guest checkout emphasis)",
        reason: `Only ${Math.round((cartConversion ?? 0) * 100)}% of add-to-carts become paid orders.`,
        expectedImpact: "+10–20% cart→paid conversion if drop-off is guest-checkout hesitation.",
        risk: "medium",
        featureFlagKey: "store_brain_guest_checkout_emphasis",
      });
    } else if (checkoutStarts > 0 && paidOrders === 0) {
      experiments.push({
        title: "Investigate checkout completion failure",
        reason: `${checkoutStarts} checkout starts this week but zero paid orders — likely payment or shipping blocker.`,
        expectedImpact: "Recovering even 30% of started checkouts unblocks revenue.",
        risk: "low",
        featureFlagKey: "store_brain_checkout_diagnostic",
      });
    }

    if (lowPerformers.length >= 3) {
      experiments.push({
        title: "Refresh imagery/copy on cold products",
        reason: `${lowPerformers.length}+ active products had zero sales this week.`,
        expectedImpact: "Better hero image / description typically lifts CTR 15–30%.",
        risk: "low",
        featureFlagKey: "store_brain_cold_product_refresh",
      });
    }

    if (feedSkipped.length > 0) {
      experiments.push({
        title: "Fix products excluded from ad feeds",
        reason: `${feedSkipped.length} products are being skipped from Google/Meta/TikTok feeds — invisible to paid channels.`,
        expectedImpact: "Full catalog eligibility for ad channels.",
        risk: "low",
        featureFlagKey: "store_brain_feed_repair",
      });
    }

    if (revenueDeltaPct !== null && revenueDeltaPct < -0.2) {
      experiments.push({
        title: "Run a limited-time offer to arrest revenue decline",
        reason: `Revenue is down ${Math.round((revenueDeltaPct ?? 0) * -100)}% vs the prior 7 days.`,
        expectedImpact: "Short-term revenue bump; validates price sensitivity.",
        risk: "medium",
        featureFlagKey: "store_brain_recovery_offer",
      });
    }

    // Guarantee 3 suggestions when sparse — safe evergreen defaults.
    const fallbacks: Experiment[] = [
      {
        title: "Add a hero product to the homepage",
        reason: "A single anchor product improves first-view engagement.",
        expectedImpact: "More product_view events, better attribution baseline.",
        risk: "low",
        featureFlagKey: "store_brain_homepage_hero",
      },
      {
        title: "Enable a first-order welcome discount",
        reason: "Removes hesitation for new visitors with no reviews baseline.",
        expectedImpact: "Higher first-time conversion, at margin cost.",
        risk: "medium",
        featureFlagKey: "store_brain_welcome_discount",
      },
      {
        title: "Show low-stock urgency on eligible products",
        reason: "Real scarcity signals convert; only surfaced where stock is genuinely low.",
        expectedImpact: "Small conversion lift on affected PDPs.",
        risk: "low",
        featureFlagKey: "store_brain_low_stock_urgency",
      },
    ];
    for (const fb of fallbacks) {
      if (experiments.length >= 3) break;
      if (!experiments.find((e) => e.featureFlagKey === fb.featureFlagKey)) experiments.push(fb);
    }

    return {
      generatedAt: new Date().toISOString(),
      windowDays: 7,
      weeksAgo,
      windowStart: since,
      windowEnd,
      dataIsLimited,
      kpi,
      revenueDeltaPct,
      topProducts,
      lowPerformers,
      wishlistDemand,
      feed: { included: feedIncluded, skipped: feedSkipped },
      experiments: experiments.slice(0, 3),
      dataSources: [
        "store_events",
        "analytics_events",
        "orders",
        "order_items",
        "products",
        "wishlists",
        "store_feed.loadFeedItems",
      ],
    };
  });
