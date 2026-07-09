import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_notifications_summary",
  title: "Get my notifications summary",
  description: "Return counts of unread notifications and the most recent 10 for the signed-in user.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Not authenticated", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("notifications")
      .select("id, kind, title, body, is_read, created_at")
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return errorResult("Could not load notifications", "notifications_read_failed");
    const unread = (data ?? []).filter((n: any) => !n.is_read).length;
    return jsonResult({ unread_count: unread, recent: data ?? [] });
  },
});
