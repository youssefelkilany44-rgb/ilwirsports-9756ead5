import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Admin · Visitor Activity — live, per-visitor funnel timeline.
 *
 * Source of truth: `analytics_events` (page_view, store_view, product_view,
 * cart_add, checkout_start) plus `store_events` (checkout_start,
 * payment_success — the verified server webhook path for purchases).
 *
 * A visitor is keyed by visitor_id (durable localStorage ID), falling back to
 * session_id (tab) then user_id. Country/location is never inferred here;
 * Store Live View owns aggregate location pins.
 */
export type VisitorEventKind =
  | "page_view"
  | "store_view"
  | "product_view"
  | "cart_add"
  | "checkout_start"
  | "purchase";

export type VisitorTimelineEntry = {
  at: string;
  kind: VisitorEventKind;
  detail: string;
};

export type VisitorSummary = {
  key: string;
  firstSeen: string;
  lastSeen: string;
  signedIn: boolean;
  displayName: string | null;
  username: string | null;
  tier: string | null;
  pageViews: number;
  storeViews: number;
  productViews: number;
  cartAdds: number;
  checkoutStarts: number;
  purchases: number;
  lastPath: string;
  recent: VisitorTimelineEntry[];
};

export type VisitorActivityResponse = {
  updatedAt: string;
  windowHours: number;
  totals: {
    visitors: number;
    pageViews: number;
    storeViews: number;
    productViews: number;
    cartAdds: number;
    checkoutStarts: number;
    purchases: number;
  };
  visitors: VisitorSummary[];
};

const inputSchema = z.object({
  hours: z.number().int().min(1).max(72).default(24),
});

const TRACKED_EVENTS = ["page_view", "store_view", "product_view", "cart_add", "checkout_start"] as const;
const EVENT_LIMIT = 6000;
const VISITOR_LIMIT = 200;
const TIMELINE_LIMIT = 12;

export const getAdminVisitorActivity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input ?? {}))
  .handler(async ({ context, data }): Promise<VisitorActivityResponse> => {
    const { supabase, userId } = context as any;
    // Only admins may inspect per-visitor telemetry; no public RPC.
    const { data: admin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId, _role: "admin",
    });
    if (roleError || !admin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = Date.now();
    const since = new Date(now - data.hours * 3_600_000).toISOString();

    const [eventsRead, purchasesRead] = await Promise.all([
      supabaseAdmin.from("analytics_events")
        .select("name,visitor_id,session_id,user_id,path,props,created_at")
        .in("name", [...TRACKED_EVENTS])
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(EVENT_LIMIT),
      supabaseAdmin.from("store_events")
        .select("event,mode,order_id,created_at")
        .in("event", ["payment_success"])
        .eq("mode", "live")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(2000),
    ]);
    // Purchase attribution: payment_success carries order_id; the order row
    // carries user_id. Attribute a purchase to a visitor only through a
    // signed-in user_id already seen in the same window — never guess.
    const purchaseRows = (purchasesRead.data as any[] | null) ?? [];
    const orderIds = [...new Set(purchaseRows.map((r) => r.order_id).filter((id): id is string => typeof id === "string"))];
    const orderUser = new Map<string, string>();
    if (orderIds.length) {
      const { data: orderRows } = await supabaseAdmin
        .from("orders")
        .select("id,user_id")
        .in("id", orderIds);
      for (const row of (orderRows as any[] | null) ?? []) {
        if (row?.id && row?.user_id) orderUser.set(row.id, row.user_id);
      }
    }
    if (eventsRead.error || !eventsRead.data) throw new Error("Visitor events unavailable.");
    if (purchasesRead.error || !purchasesRead.data) throw new Error("Purchase events unavailable.");

    type Row = {
      name: string;
      visitor_id: string | null;
      session_id: string | null;
      user_id: string | null;
      path: string | null;
      props: Record<string, unknown> | null;
      created_at: string;
    };

    const visitors = new Map<string, VisitorSummary>();
    const userKey = new Map<string, string>();
    const touch = (key: string, at: string): VisitorSummary => {
      let v = visitors.get(key);
      if (!v) {
        v = {
          key, firstSeen: at, lastSeen: at, signedIn: false,
          displayName: null, username: null, tier: null,
          pageViews: 0, storeViews: 0, productViews: 0, cartAdds: 0,
          checkoutStarts: 0, purchases: 0, lastPath: "", recent: [],
        };
        visitors.set(key, v);
      }
      if (at < v.firstSeen) v.firstSeen = at;
      if (at > v.lastSeen) v.lastSeen = at;
      return v;
    };

    for (const row of eventsRead.data as Row[]) {
      const key = row.visitor_id || row.session_id || row.user_id || "unknown";
      const v = touch(key, row.created_at);
      if (row.user_id) {
        v.signedIn = true;
        userKey.set(row.user_id, key);
      }
      const path = row.path || (typeof row.props?.path === "string" ? row.props.path : "");
      if (path) v.lastPath = path;
      const detail =
        row.name === "page_view" ? path || "/" :
        row.name === "product_view" ? String(row.props?.product_name ?? row.props?.product_id ?? "") :
        row.name === "cart_add" ? String(row.props?.product_name ?? row.props?.product_id ?? "") :
        row.name === "checkout_start" ? String(row.props?.value ?? "") : path || "";
      switch (row.name) {
        case "page_view": v.pageViews += 1; break;
        case "store_view": v.storeViews += 1; break;
        case "product_view": v.productViews += 1; break;
        case "cart_add": v.cartAdds += 1; break;
        case "checkout_start": v.checkoutStarts += 1; break;
      }
      if (v.recent.length < TIMELINE_LIMIT) {
        v.recent.push({ at: row.created_at, kind: row.name as VisitorEventKind, detail });
      }
    }

    // Attach purchases to visitors via order_id → orders row identity when
    // possible; store_events has no visitor_id, so attribute by timestamp
    // window to the most recently active visitor is WRONG — instead count
    // purchases at the window level only, and expose them in totals.
    const purchaseCount = purchaseRows.length;
    for (const row of purchaseRows) {
      const uid = row?.order_id ? orderUser.get(row.order_id) : undefined;
      if (!uid) continue;
      const vKey = userKey.get(uid) ?? uid;
      const v = visitors.get(vKey) ?? touch(vKey, row.created_at);
      if (v) {
        v.purchases += 1;
        v.recent.push({ at: row.created_at, kind: "purchase", detail: String(row.order_id ?? "") });
      }
    }

    // Identity enrichment: name + membership tier for signed-in visitors,
    // from profiles (display_tier is synced from memberships by trigger).
    const signedInUserIds = [...userKey.keys()];
    if (signedInUserIds.length) {
      const { data: profileRows } = await supabaseAdmin
        .from("profiles")
        .select("id,display_name,username,display_tier")
        .in("id", signedInUserIds);
      for (const row of (profileRows as any[] | null) ?? []) {
        const key = row?.id ? userKey.get(row.id) : undefined;
        const v = key ? visitors.get(key) : undefined;
        if (v) {
          v.displayName = typeof row.display_name === "string" && row.display_name.trim() ? row.display_name.trim() : null;
          v.username = typeof row.username === "string" && row.username.trim() ? row.username.trim() : null;
          v.tier = typeof row.display_tier === "string" && row.display_tier.trim() ? row.display_tier.trim() : null;
        }
      }
    }

    const list = [...visitors.values()]
      .sort((a, b) => (a.lastSeen < b.lastSeen ? 1 : -1))
      .slice(0, VISITOR_LIMIT);

    const totals = {
      visitors: visitors.size,
      pageViews: 0, storeViews: 0, productViews: 0, cartAdds: 0,
      checkoutStarts: 0, purchases: purchaseCount,
    };
    for (const v of visitors.values()) {
      totals.pageViews += v.pageViews;
      totals.storeViews += v.storeViews;
      totals.productViews += v.productViews;
      totals.cartAdds += v.cartAdds;
      totals.checkoutStarts += v.checkoutStarts;
    }

    return {
      updatedAt: new Date(now).toISOString(),
      windowHours: data.hours,
      totals,
      visitors: list,
    };
  });
