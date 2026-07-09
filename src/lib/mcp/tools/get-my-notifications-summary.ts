import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

// Group raw notification `type` values into user-facing buckets.
function bucketFor(type: string): "sessions" | "clubs" | "rewards" | "payments_orders" | "other" {
  const t = (type ?? "").toLowerCase();
  if (t.startsWith("session") || t === "plan_reminder" || t === "weather_alert") return "sessions";
  if (t.startsWith("club") || t.includes("membership")) return "clubs";
  if (t === "discount" || t.includes("reward") || t.includes("xp") || t.includes("boost")) return "rewards";
  if (t.startsWith("payment") || t.includes("order")) return "payments_orders";
  return "other";
}

export default defineTool({
  name: "get_my_notifications_summary",
  title: "Ask ILWIR: my notifications summary",
  description: "Unread notifications grouped by sessions, clubs, rewards, and payments/orders — plus the 10 most recent items.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("notifications")
      .select("id, type, title, body, read_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return errorResult("Could not load notifications.", "notifications_read_failed");
    const all = data ?? [];
    const unread = all.filter((n: any) => !n.read_at);
    const groups: Record<string, { count: number; items: any[] }> = {
      sessions: { count: 0, items: [] },
      clubs: { count: 0, items: [] },
      rewards: { count: 0, items: [] },
      payments_orders: { count: 0, items: [] },
      other: { count: 0, items: [] },
    };
    for (const n of unread) {
      const b = bucketFor((n as any).type);
      groups[b].count += 1;
      if (groups[b].items.length < 5) groups[b].items.push(n);
    }
    return jsonResult({
      unread_count: unread.length,
      groups,
      recent: all.slice(0, 10),
      next_action: unread.length === 0
        ? "You're all caught up. Open the Notifications tab any time to review."
        : `You have ${unread.length} unread. Start with sessions and payments — those need the fastest action.`,
    });
  },
});
