import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NOTIFICATION_EVENTS, getEventByName } from "@/lib/notification-events";

export type NotificationEventRow = (typeof NOTIFICATION_EVENTS)[number] & {
  lastFiredAt: string | null;
  lastDayCount: number;
};

const HistoryEvidenceSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string(),
  body: z.string(),
  url: z.string().nullable(),
  category: z.string().nullable(),
  dedupe_key: z.string().nullable(),
  created_at: z.string(),
  opened_at: z.string().nullable(),
  clicked_at: z.string().nullable(),
  push_metrics_version: z.number().int(),
  push_state: z.string(),
  push_received_at: z.string().nullable(),
  push_displayed_at: z.string().nullable(),
  push_opened_at: z.string().nullable(),
  push_clicked_at: z.string().nullable(),
});

function projectHistoryEvidence(h: z.infer<typeof HistoryEvidenceSchema>) {
  return {
    id: h.id,
    user_id: h.user_id,
    title: h.title,
    body: h.body,
    url: h.url,
    category: h.category,
    dedupe_key: h.dedupe_key,
    created_at: h.created_at,
    status: h.push_metrics_version === 2 ? h.push_state : "legacy_ambiguous",
    received_at: h.push_metrics_version === 2 ? h.push_received_at : null,
    displayed_at: h.push_metrics_version === 2 ? h.push_displayed_at : null,
    opened_at: h.push_metrics_version === 2 ? h.push_opened_at : null,
    clicked_at: h.push_metrics_version === 2 ? h.push_clicked_at : null,
    inbox_opened_at: h.opened_at,
    inbox_clicked_at: h.clicked_at,
  };
}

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
    if (isAdmin !== true) throw new Error("Forbidden");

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
      if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0)
        throw new Error("Notification event count is unavailable.");
      rows.push({
        ...ev,
        lastFiredAt: (latest as { created_at: string } | null)?.created_at ?? null,
        lastDayCount: count,
      });
    }
    return { events: rows };
  });

/**
 * Admin-only: latest notification_history rows for a single registry event,
 * matched via `dedupe_key LIKE '<prefix>:%'`. History creation and inbox
 * interaction are not push receipt evidence. Only v2 receipt stamps establish
 * device observations; legacy rows keep their explicit ambiguous state.
 */
export const listEventNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { event: string; limit?: number }) =>
    z.object({ event: z.string().min(1), limit: z.number().min(1).max(200).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isAdmin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleError) throw new Error("Admin role check failed.");
    if (isAdmin !== true) throw new Error("Forbidden");
    const def = getEventByName(data.event);
    if (!def)
      return { event: data.event, rows: [] as Array<ReturnType<typeof projectHistoryEvidence>> };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const prefix = `${def.dedupePrefix}:`;
    const { data: hist, error: historyError } = await supabaseAdmin
      .from("notification_history")
      .select(
        "id,user_id,title,body,url,category,status,dedupe_key,created_at,opened_at,clicked_at,push_metrics_version,push_state,push_received_at,push_displayed_at,push_opened_at,push_clicked_at",
      )
      .like("dedupe_key", `${prefix}%`)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 50);
    if (historyError || !Array.isArray(hist))
      throw new Error("Notification event records could not be loaded.");
    const receipt = z.array(HistoryEvidenceSchema).safeParse(hist);
    if (!receipt.success) throw new Error("Notification event evidence is invalid.");
    const rows = receipt.data.map(projectHistoryEvidence);
    return { event: data.event, registry: def, rows };
  });
