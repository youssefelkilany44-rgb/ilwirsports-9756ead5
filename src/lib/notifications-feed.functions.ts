/**
 * Notification Center server functions.
 *
 * Reads `public.notifications` (RLS scopes to caller) and stitches each row
 * with its matching `notification_deliveries` row to surface category /
 * priority / campaign — which the cinematic UI uses for icons and tone.
 *
 * Mutations:
 *   - markNotificationRead(id)   — sets read_at + opened_at
 *   - markAllRead()              — bulk
 *   - quietCategory(category)    — flips the matching profiles_private
 *                                  notif_* boolean to false (per-category
 *                                  "shush"); also handles "all" via
 *                                  notif_minimal_mode = true.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type NotifFeedRow = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
  category: string | null;
  priority: number | null;
  campaign_id: string | null;
  email_idempotency_key: string | null;
};

export const listMyNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        limit: z.number().int().min(1).max(50).optional(),
        before: z.string().datetime({ offset: true, precision: 6 }).optional(), // ISO created_at cursor
      })
      .optional()
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const limit = data?.limit ?? 25;
    let q = supabase
      .from("notifications")
      .select("id, type, title, body, link, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (data?.before) q = q.lt("created_at", data.before);
    const { data: notifs, error } = await q;
    if (error) throw new Error(error.message);
    const all = (notifs ?? []) as any[];
    const hasMore = all.length > limit;
    const rows = hasMore ? all.slice(0, limit) : all;

    // Global unread count via cheap head request.
    const { count: unreadCount } = await supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .is("read_at", null);

    if (rows.length === 0) {
      return {
        rows: [] as NotifFeedRow[],
        unread: unreadCount ?? 0,
        hasMore: false,
        nextBefore: null as string | null,
      };
    }

    const ids = rows.map((r) => r.id);
    const { data: dels } = await supabase
      .from("notification_deliveries")
      .select("notification_id, category, priority, campaign_id, metadata")
      .in("notification_id", ids);
    const byId = new Map<string, any>();
    for (const d of dels ?? []) {
      if (d.notification_id) byId.set(d.notification_id, d);
    }

    const merged: NotifFeedRow[] = rows.map((r) => {
      const d = byId.get(r.id);
      const meta = (d?.metadata ?? null) as Record<string, any> | null;
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body ?? null,
        link: r.link ?? null,
        read_at: r.read_at ?? null,
        created_at: r.created_at,
        category: d?.category ?? null,
        priority: d?.priority ?? null,
        campaign_id: d?.campaign_id ?? null,
        email_idempotency_key:
          (meta?.email_idempotency_key as string | undefined) ??
          (meta?.email_message_id as string | undefined) ??
          null,
      };
    });
    return {
      rows: merged,
      unread: unreadCount ?? 0,
      hasMore,
      nextBefore: hasMore ? rows[rows.length - 1].created_at : null,
    };
  });

export const markNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", data.id)
      .is("read_at", null);
    if (error) throw new Error(error.message);
    // Stamp opened_at on the delivery row so the central suppression logic
    // sees engagement.
    await supabase
      .from("notification_deliveries")
      .update({ opened_at: nowIso })
      .eq("notification_id", data.id)
      .is("opened_at", null);
    return { ok: true };
  });

export const markAllNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("user_id", userId)
      .is("read_at", null);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// Categories the UI exposes as "Quiet" pills. "all" maps to minimal mode.
const QUIETABLE = z.enum([
  "all",
  "session_reminder",
  "host_op",
  "club",
  "tournament",
  "mvp",
  "achievement",
  "promo",
  "admin_broadcast",
]);

const CATEGORY_TO_PREF: Record<string, string | null> = {
  session_reminder: "notif_sessions",
  host_op: "notif_sessions",
  tournament: "notif_sessions",
  club: "notif_clubs",
  mvp: "notif_achievements",
  achievement: "notif_achievements",
  promo: "notif_drops",
  // admin_broadcast / security / weather have no per-category toggle —
  // fall back to minimal mode for those.
  admin_broadcast: null,
};

export const quietCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ category: QUIETABLE, on: z.boolean().default(true) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (data.category === "all") {
      const { error } = await supabase
        .from("profiles_private")
        .update({ notif_minimal_mode: data.on })
        .eq("id", userId);
      if (error) throw new Error(error.message);
      return { ok: true, applied: "minimal_mode" };
    }
    const col = CATEGORY_TO_PREF[data.category];
    if (!col) {
      // No direct toggle — silently no-op so the UI can keep the gesture.
      return { ok: true, applied: "noop" };
    }
    // Quieting = set pref column to false; unquieting = true.
    const { error } = await supabase
      .from("profiles_private")
      .update({ [col]: !data.on })
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true, applied: col };
  });
