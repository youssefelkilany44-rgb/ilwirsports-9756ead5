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
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const oneDayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();

    const rows: NotificationEventRow[] = [];
    for (const ev of NOTIFICATION_EVENTS) {
      const prefix = `${ev.dedupePrefix}:`;
      // latest
      const { data: latest } = await supabaseAdmin
        .from("notification_history")
        .select("created_at")
        .like("dedupe_key", `${prefix}%`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      // 24h count
      const { count } = await supabaseAdmin
        .from("notification_history")
        .select("id", { count: "exact", head: true })
        .like("dedupe_key", `${prefix}%`)
        .gte("created_at", oneDayAgo);
      rows.push({
        ...ev,
        lastFiredAt: (latest as { created_at: string } | null)?.created_at ?? null,
        lastDayCount: count ?? 0,
      });
    }
    return { events: rows };
  });
