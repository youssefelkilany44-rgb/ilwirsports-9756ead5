import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NOTIFICATION_EVENTS, getEventByName } from "@/lib/notification-events";

export type NotificationEventRow = (typeof NOTIFICATION_EVENTS)[number] & {
  lastFiredAt: string | null;
  lastDayCount: number;
};

/**
 * Admin-only registry view. Each registry row is joined with the most
 * recent `notification_history` row whose `dedupe_key LIKE '<prefix>:%'`,
 * giving the admin moderation team a live coverage matrix.
 */
export const listNotificationEvents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleError) throw new Error("Admin role check failed.");
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const oneDayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();

    const rows: NotificationEventRow[] = [];
    for (const ev of NOTIFICATION_EVENTS) {
      const prefix = `${ev.dedupePrefix}:`;
      // latest
      const { data: latest, error: latestError } = await supabaseAdmin
        .from("notification_history")
        .select("created_at")
        .like("dedupe_key", `${prefix}%`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      // 24h count
      const { count, error: countError } = await supabaseAdmin
        .from("notification_history")
        .select("id", { count: "exact", head: true })
        .like("dedupe_key", `${prefix}%`)
        .gte("created_at", oneDayAgo);
      if (latestError) throw new Error("Notification event history could not be loaded.");
      if (countError) throw new Error("Notification event count could not be loaded.");
      rows.push({
        ...ev,
        lastFiredAt: (latest as { created_at: string } | null)?.created_at ?? null,
        lastDayCount: count ?? 0,
      });
    }
    return { events: rows };
  });

/**
 * Admin-only: latest notification_history rows for a single registry event,
 * matched via `dedupe_key LIKE '<prefix>:%'`. Returns push status + email
 * delivery + opened/clicked progression so admins can audit a campaign or
 * a specific order end-to-end.
 */
export const listEventNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { event: string; limit?: number }) =>
    z.object({ event: z.string().min(1), limit: z.number().min(1).max(200).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleError) throw new Error("Admin role check failed.");
    if (!isAdmin) throw new Error("Forbidden");
    const def = getEventByName(data.event);
    if (!def) return { event: data.event, rows: [] as any[] };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const prefix = `${def.dedupePrefix}:`;
    const { data: hist, error: historyError } = await supabaseAdmin
      .from("notification_history")
      .select(
        "id,user_id,title,body,url,category,status,dedupe_key,created_at,delivered_at,opened_at,clicked_at",
      )
      .like("dedupe_key", `${prefix}%`)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 50);
    if (historyError) throw new Error("Notification deliveries could not be loaded.");
    return { event: data.event, registry: def, rows: hist ?? [] };
  });
