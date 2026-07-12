import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

type Bucket = "sessions" | "clubs" | "rewards" | "payments_orders" | "other";

// Group raw notification `type` values into user-facing buckets.
function bucketFor(type: string): Bucket {
  const t = (type ?? "").toLowerCase();
  if (t.startsWith("session") || t === "plan_reminder" || t === "weather_alert") return "sessions";
  if (t.startsWith("club") || t.includes("membership")) return "clubs";
  if (t === "discount" || t.includes("reward") || t.includes("xp") || t.includes("boost"))
    return "rewards";
  if (t.startsWith("payment") || t.includes("order")) return "payments_orders";
  return "other";
}

const BUCKET_FALLBACK: Record<Bucket, string> = {
  sessions: "/sessions",
  clubs: "/clubs",
  rewards: "/rewards",
  payments_orders: "/orders",
  other: "/notifications",
};

function deepLinkFor(n: { link?: string | null; type: string }): string {
  if (n.link && typeof n.link === "string" && n.link.trim().length > 0) return n.link;
  return BUCKET_FALLBACK[bucketFor(n.type)];
}

export default defineTool({
  name: "get_my_notifications_summary",
  title: "Ask ILWIR: my notifications summary",
  description:
    "Unread notifications grouped by sessions, clubs, rewards, and payments/orders — each item includes a deep_link so you can jump to the related page. Pair with `mark_notifications_read` to clear them.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("notifications")
      .select("id, type, title, body, link, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return errorResult("Could not load notifications.", "notifications_read_failed");

    const all = (data ?? []).map((n: any) => ({ ...n, deep_link: deepLinkFor(n) }));
    const unread = all.filter((n: any) => !n.read_at);

    const groups: Record<Bucket, { count: number; items: any[]; mark_read_hint: string }> = {
      sessions: {
        count: 0,
        items: [],
        mark_read_hint: "Call mark_notifications_read with bucket='sessions'.",
      },
      clubs: {
        count: 0,
        items: [],
        mark_read_hint: "Call mark_notifications_read with bucket='clubs'.",
      },
      rewards: {
        count: 0,
        items: [],
        mark_read_hint: "Call mark_notifications_read with bucket='rewards'.",
      },
      payments_orders: {
        count: 0,
        items: [],
        mark_read_hint: "Call mark_notifications_read with bucket='payments_orders'.",
      },
      other: {
        count: 0,
        items: [],
        mark_read_hint: "Call mark_notifications_read with bucket='other'.",
      },
    };
    for (const n of unread) {
      const b = bucketFor(n.type);
      groups[b].count += 1;
      if (groups[b].items.length < 5) groups[b].items.push(n);
    }
    return jsonResult({
      unread_count: unread.length,
      groups,
      recent: all.slice(0, 10),
      next_action:
        unread.length === 0
          ? "You're all caught up. Open the Notifications tab any time to review."
          : `You have ${unread.length} unread. Tap a deep_link to jump straight to it, or call mark_notifications_read to clear a bucket.`,
    });
  },
});
