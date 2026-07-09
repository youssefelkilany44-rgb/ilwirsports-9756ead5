import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_session_brief",
  title: "Ask ILWIR: session brief",
  description: "Baby-step brief for a session: what, when, where, host, fee, spots left, and next best action.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data: s, error } = await sb
      .from("sessions")
      .select("id, title, sport_id, start_at, end_at, venue_name, venue_address, city, fee_cents, currency, capacity, host_id, status, visibility, description, min_skill, access, sports(name)")
      .eq("id", session_id)
      .maybeSingle();
    if (error) return errorResult("Could not load session.", "session_read_failed");
    if (!s) return errorResult("Session not found or not visible to you.", "not_found");
    const { data: parts } = await sb.from("session_participants").select("user_id, status").eq("session_id", session_id);
    const joined = (parts ?? []).filter((p: any) => p.status !== "cancelled").length;
    const mine = (parts ?? []).find((p: any) => p.user_id === ctx.getUserId());
    const spotsLeft = Math.max(0, ((s as any).capacity ?? 0) - joined);
    const feeText = (s as any).fee_cents === 0 ? "Free" : `${(((s as any).fee_cents ?? 0) / 100).toFixed(2)} ${(s as any).currency ?? ""}`.trim();
    const nextAction = mine
      ? "You're in. Save your QR check-in, and arrive 10 min early."
      : spotsLeft > 0
      ? "Spot available — confirm to join."
      : "Session is full. Try another nearby session.";
    return jsonResult({
      session: s,
      spots_left: spotsLeft,
      joined: !!mine,
      fee_text: feeText,
      brief: {
        what: `${(s as any).sports?.name ?? "Session"} — ${(s as any).title}`,
        when: (s as any).start_at,
        where: `${(s as any).venue_name ?? ""}${(s as any).city ? `, ${(s as any).city}` : ""}`.trim(),
        fee: feeText,
        spots: `${spotsLeft} of ${(s as any).capacity ?? "?"} left`,
        access: (s as any).access ?? "public",
      },
      next_action: nextAction,
    });
  },
});
