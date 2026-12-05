import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, supabaseServiceRole, errorResult, jsonResult } from "./_admin";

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
    // Same atomic path as the web leave (sessions.functions.ts leaveSession):
    // the RPC applies the attended/kicked guards, sets status 'left', promotes
    // the oldest waitlister and is service_role only. userId comes from the
    // verified MCP token, never from tool input.
    const admin = supabaseServiceRole();
    const { data: row, error: readErr } = await admin
      .from("session_participants")
      .select("status")
      .eq("session_id", session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (readErr) return errorResult("Could not leave — please try from the app.", "leave_failed");
    if (!row) return errorResult("You're not in this session.", "not_participant");
    if ((row as any).status === "left")
      return jsonResult({ ok: true, left: true, message: `You've already left "${(s as any).title}".` });
    if ((row as any).status === "kicked")
      return errorResult("You were removed from this session by the host.", "kicked");
    const { data: transition, error } = await admin.rpc(
      "release_session_participant_and_promote_waitlist",
      {
        p_session_id: session_id,
        p_user_id: userId,
        p_rsvp_at: new Date().toISOString(),
        p_actor_id: userId,
        p_action: "self_leave",
      },
    );
    if (error) {
      if (String(error.message ?? "").includes("ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE"))
        return errorResult(
          "Your attendance is already recorded, so you can't leave this session.",
          "attendance_preserved",
        );
      return errorResult("Could not leave — please try from the app.", "leave_failed");
    }
    const t = transition as { updated?: boolean; promoted_user_id?: unknown } | null;
    if (!t?.updated) return errorResult("Your spot changed — refresh and try again.", "leave_failed");
    if (typeof t.promoted_user_id === "string") {
      try {
        const { enqueueNotification } = await import("@/lib/notify.server");
        await enqueueNotification({
          userId: t.promoted_user_id,
          category: "session_reminder",
          type: "waitlist_promoted",
          title: "You're in!",
          body: `A spot opened up for ${(s as any).title ?? "the session"} — you've been promoted from the waitlist.`,
          link: `/sessions/${session_id}`,
          dedupKey: `waitlist-promote:${session_id}:${t.promoted_user_id}`,
          priority: 8,
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonResult({
      ok: true,
      left: true,
      message: `You've left "${(s as any).title}". Barakah — see you next time.`,
    });
  },
});
