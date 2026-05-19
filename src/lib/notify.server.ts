/**
 * Central notification dispatcher.
 *
 * All notification senders (smart session reminders, host operation pushes,
 * admin broadcasts, weather alerts, MVP awards) must call `enqueueNotification`
 * instead of writing to `public.notifications` directly. The underlying
 * `enqueue_notification` RPC enforces:
 *   - user preference + Minimal Mode gates
 *   - per-user quiet hours (local timezone)
 *   - daily caps (2 promo/day, 1 admin/day)
 *   - 3-hour cooldown per category for low/medium priority
 *   - dedupe by (user, category, key)
 *   - engagement-decay suppression after 5 ignored in a row
 *
 * Server-only. Uses the service role; never import from client code.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type NotificationCategory =
  | "system"
  | "session_reminder"
  | "host_op"
  | "club"
  | "tournament"
  | "mvp"
  | "weather"
  | "admin_broadcast"
  | "promo"
  | "security"
  | "achievement";

export type EnqueueArgs = {
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
  /** Same (user, category, key) is delivered at most once. */
  dedupKey?: string | null;
  /** 1 (low) – 10 (critical). 8+ bypasses cooldown; 9+ admin bypasses daily cap. */
  priority?: number;
  campaignId?: string | null;
  metadata?: Record<string, unknown>;
};

export type EnqueueResult =
  | { sent: true; notificationId: string }
  | { sent: false; reason: string };

export async function enqueueNotification(args: EnqueueArgs): Promise<EnqueueResult> {
  const { data, error } = await supabaseAdmin.rpc("enqueue_notification", {
    _user_id: args.userId,
    _category: args.category,
    _type: args.type,
    _title: args.title,
    _body: args.body ?? undefined,
    _link: args.link ?? undefined,
    _dedup_key: args.dedupKey ?? undefined,
    _priority: Math.max(1, Math.min(10, Math.round(args.priority ?? 5))),
    _campaign_id: args.campaignId ?? undefined,
    _metadata: (args.metadata ?? {}) as never,
  });
  if (error) {
    return { sent: false, reason: `rpc_error:${error.message}` };
  }
  const row = data as { sent?: boolean; reason?: string; notification_id?: string } | null;
  if (row?.sent && row.notification_id) {
    return { sent: true, notificationId: row.notification_id };
  }
  return { sent: false, reason: row?.reason ?? "unknown" };
}

/**
 * Fan a single notification out to many users. Calls run in parallel batches
 * of 25 to keep the service role pool happy on large broadcasts.
 */
export async function enqueueMany(
  userIds: string[],
  base: Omit<EnqueueArgs, "userId">,
): Promise<{ sent: number; skipped: number }> {
  let sent = 0;
  let skipped = 0;
  const batchSize = 25;
  for (let i = 0; i < userIds.length; i += batchSize) {
    const chunk = userIds.slice(i, i + batchSize);
    const results = await Promise.all(
      chunk.map((uid) => enqueueNotification({ ...base, userId: uid })),
    );
    for (const r of results) {
      if (r.sent) sent += 1;
      else skipped += 1;
    }
  }
  return { sent, skipped };
}
