import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "list_my_sessions",
  title: "Ask ILWIR: my sessions",
  description:
    "List the signed-in player's active sessions (joined + hosted) with a suggested next action per row.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() as string;
    const nowIso = new Date().toISOString();
    const [{ data: hosted }, { data: parts }] = await Promise.all([
      sb
        .from("sessions")
        .select("id, title, start_at, venue_name, city, status")
        .eq("host_id", userId)
        .gte("start_at", nowIso)
        .order("start_at"),
      sb
        .from("session_participants")
        .select("session_id, status")
        .eq("user_id", userId)
        .neq("status", "cancelled"),
    ]);
    const joinedIds = (parts ?? []).map((p: any) => p.session_id);
    const { data: joined } = joinedIds.length
      ? await sb
          .from("sessions")
          .select("id, title, start_at, venue_name, city, status, host_id")
          .in("id", joinedIds)
          .gte("start_at", nowIso)
          .order("start_at")
      : { data: [] as any[] };
    const shape = (rows: any[], role: "host" | "player") =>
      rows.map((r) => ({
        ...r,
        role,
        next_action: role === "host" ? "Open host tools" : "Open chat · QR check-in · Check venue",
      }));
    return jsonResult({
      hosted: shape(hosted ?? [], "host"),
      joined: shape(
        (joined ?? []).filter((r: any) => r.host_id !== userId),
        "player",
      ),
    });
  },
});
