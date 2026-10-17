/**
 * Wishlist alert analytics — admin only.
 * All counts are real DB reads; no aggregation cache.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

async function ensureAdmin(supabase: any, userId: string) {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ADMIN_AUTHORITY_ROLES);
  if (!data || !data.length) throw new Error("Not authorized");
}

export const getWishlistAlertStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await ensureAdmin(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

    // Top wishlisted products (top 10)
    const { data: saves } = await supabaseAdmin
      .from("wishlists")
      .select("product_id, products:product_id(title, slug)");
    const savesCount = new Map<string, { title: string; slug: string; count: number }>();
    for (const r of (saves ?? []) as any[]) {
      const key = r.product_id;
      const cur = savesCount.get(key);
      if (cur) cur.count += 1;
      else
        savesCount.set(key, {
          title: r.products?.title ?? "—",
          slug: r.products?.slug ?? "",
          count: 1,
        });
    }
    const topProducts = [...savesCount.values()].sort((a, b) => b.count - a.count).slice(0, 10);

    // Alerts sent by type (last 30d, from wishlist_alert_log where status='sent')
    const { data: logs } = await supabaseAdmin
      .from("wishlist_alert_log")
      .select("alert_type, status, sent_at")
      .gte("sent_at", since);
    const alertsByType = { back_in_stock: 0, price_drop: 0, low_stock: 0 } as Record<
      string,
      number
    >;
    let failed = 0;
    for (const l of (logs ?? []) as any[]) {
      if (l.status === "sent") alertsByType[l.alert_type] = (alertsByType[l.alert_type] ?? 0) + 1;
      else if (l.status === "failed") failed += 1;
    }

    // Guest emails captured
    const { count: guestCount } = await supabaseAdmin
      .from("wishlists")
      .select("id", { count: "exact", head: true })
      .not("guest_email", "is", null);

    // Recent alert events queue (last 25)
    const { data: recentEvents } = await supabaseAdmin
      .from("wishlist_alert_events")
      .select(
        "id, kind, product_id, variant_id, old_value, new_value, event_key, created_at, processed_at",
      )
      .order("created_at", { ascending: false })
      .limit(25);

    // Recent alert log rows (last 25) — includes failure reasons + retry status
    const { data: recentLogs } = await supabaseAdmin
      .from("wishlist_alert_log")
      .select(
        "id, wishlist_id, product_id, alert_type, event_key, recipient_email, status, error, sent_at",
      )
      .order("sent_at", { ascending: false })
      .limit(25);

    // Derive "stuck" events: created > 5 min ago and still unprocessed
    const stuckCutoff = Date.now() - 5 * 60 * 1000;
    const stuckEvents = (recentEvents ?? []).filter(
      (e: any) => !e.processed_at && new Date(e.created_at).getTime() < stuckCutoff,
    ).length;

    const totalSaves = (saves ?? []).length;

    return {
      totalSaves,
      guestEmails: guestCount ?? 0,
      alertsByType,
      alertsFailed: failed,
      topProducts,
      recentEvents: recentEvents ?? [],
      recentLogs: recentLogs ?? [],
      stuckEvents,
    };
  });
