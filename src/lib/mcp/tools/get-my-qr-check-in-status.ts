import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_qr_check_in_status",
  title: "Ask ILWIR: my QR check-in status",
  description:
    "Show my QR check-in status for a session and the next step if I haven't checked in yet.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() ?? "";
    const [{ data: s }, { data: p }] = await Promise.all([
      sb
        .from("sessions")
        .select("id, title, start_at, venue_name, city, lat, lng")
        .eq("id", session_id)
        .maybeSingle(),
      sb
        .from("session_participants")
        .select("status, attended_at, joined_at")
        .eq("session_id", session_id)
        .eq("user_id", userId)
        .maybeSingle(),
    ]);
    if (!s) return errorResult("Session not found or not visible to you.", "not_found");

    if (!p || (p as any).status === "cancelled") {
      return jsonResult({
        session_id,
        session_title: (s as any).title,
        joined: false,
        checked_in: false,
        status: "not_joined",
        next_step: "Join this session first. Ask ILWIR: 'join this session'.",
      });
    }
    if ((p as any).attended_at) {
      return jsonResult({
        session_id,
        session_title: (s as any).title,
        joined: true,
        checked_in: true,
        status: "checked_in",
        checked_in_at: (p as any).attended_at,
        next_step: "You're checked in. Enjoy the session and respect the venue.",
      });
    }
    const start = new Date((s as any).start_at);
    const arriveBy = new Date(start.getTime() - 15 * 60_000).toISOString();
    return jsonResult({
      session_id,
      session_title: (s as any).title,
      joined: true,
      checked_in: false,
      status: "pending",
      arrive_by: arriveBy,
      next_step: `Open ILWIR → your session → Show QR at the venue. Aim to arrive by ${arriveBy}.`,
      where:
        `${(s as any).venue_name ?? ""}${(s as any).city ? `, ${(s as any).city}` : ""}`.trim(),
    });
  },
});
