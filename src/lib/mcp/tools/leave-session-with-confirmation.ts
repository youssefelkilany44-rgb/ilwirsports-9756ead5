import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "leave_session_with_confirmation",
  title: "Ask ILWIR: leave session (with confirmation)",
  description:
    "Two-step leave. confirm=false returns consequences. confirm=true removes your RSVP. Never leaves silently.",
  inputSchema: { session_id: z.string().uuid(), confirm: z.boolean() },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  handler: async ({ session_id, confirm }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() as string;
    const { data: s } = await sb
      .from("sessions")
      .select("id, title, start_at, host_id, fee_cents")
      .eq("id", session_id)
      .maybeSingle();
    if (!s) return errorResult("Session not found.", "not_found");
    if ((s as any).host_id === userId)
      return errorResult(
        "Hosts can't leave their own session — cancel it from the app instead.",
        "is_host",
      );

    if (!confirm) {
      return jsonResult({
        preview: true,
        will_happen: [
          `Free up your spot in "${(s as any).title}".`,
          "Your QR check-in will be invalidated.",
          ((s as any).fee_cents ?? 0) > 0
            ? "Refunds follow the host's policy — check the session page."
            : "No fee to refund.",
        ],
        next_action: "Call this tool again with confirm=true to leave.",
      });
    }
    const { error } = await sb
      .from("session_participants")
      .update({ status: "cancelled" })
      .eq("session_id", session_id)
      .eq("user_id", userId);
    if (error) return errorResult("Could not leave — please try from the app.", "leave_failed");
    return jsonResult({
      ok: true,
      left: true,
      message: `You've left "${(s as any).title}". Barakah — see you next time.`,
    });
  },
});
