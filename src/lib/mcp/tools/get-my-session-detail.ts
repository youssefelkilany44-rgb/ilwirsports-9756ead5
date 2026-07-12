import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_session_detail",
  title: "Get my session detail",
  description: "Detail for a single ILWIR session the signed-in user can view (RLS enforced).",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Not authenticated", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("sessions")
      .select(
        "id, title, sport_id, start_at, end_at, venue_name, venue_address, host_id, status, capacity, description, visibility",
      )
      .eq("id", session_id)
      .maybeSingle();
    if (error) return errorResult("Could not load session", "session_read_failed");
    if (!data) return errorResult("Session not found or not accessible", "not_found");
    const { data: parts } = await sb
      .from("session_participants")
      .select("user_id, status")
      .eq("session_id", session_id);
    return jsonResult({ session: data, participants: parts ?? [] }, "detail");
  },
});
