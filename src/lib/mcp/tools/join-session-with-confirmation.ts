import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "join_session_with_confirmation",
  title: "Ask ILWIR: join session (with confirmation)",
  description:
    "Two-step join. Call with confirm=false first to preview what will happen. Call with confirm=true to join or be waitlisted. Never joins silently.",
  inputSchema: {
    session_id: z.string().uuid(),
    confirm: z.boolean().describe("Must be true to actually join. False returns a preview only."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ session_id, confirm }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() as string;
    const { data: s, error } = await sb
      .from("sessions")
      .select(
        "id, title, start_at, end_at, venue_name, fee_cents, currency, capacity, status, host_id, joins_locked",
      )
      .eq("id", session_id)
      .maybeSingle();
    if (error || !s) return errorResult("Session not available.", "not_found");
    if (
      !["scheduled", "live"].includes(String(s.status)) ||
      (s.end_at && new Date(s.end_at).getTime() <= Date.now())
    ) {
      return errorResult("This session is closed or has ended.", "session_closed");
    }

    if (!confirm) {
      // Preview only. The participant list can go stale; the locked join_session
      // RPC is the ONLY authority for capacity, moderation and waitlisting.
      const { data: parts, error: partsError } = await sb
        .from("session_participants")
        .select("user_id, status")
        .eq("session_id", session_id);
      if (partsError)
        return errorResult("Session preview is temporarily unavailable.", "preview_failed");
      const mine = (parts ?? []).find((p) => p.user_id === userId);
      if (mine?.status === "kicked")
        return errorResult("You were removed from this session.", "kicked");
      if (["joined", "attended", "waitlist"].includes(mine?.status ?? "")) {
        return jsonResult({
          ok: true,
          already_joined: true,
          status: mine?.status,
          message:
            mine?.status === "waitlist"
              ? "You're already on the waitlist."
              : "You're already in this session.",
        });
      }
      if (s.joins_locked && s.host_id !== userId)
        return errorResult("Joins are locked for this session.", "joins_locked");

      const occupied = (parts ?? []).filter(
        (p) => p.status === "joined" || p.status === "attended",
      ).length;
      const spotsLeft = Math.max(0, (s.capacity ?? 0) - occupied);
      const feeText =
        s.fee_cents === 0
          ? "Free"
          : `${((s.fee_cents ?? 0) / 100).toFixed(2)} ${s.currency ?? ""}`.trim();
      return jsonResult({
        preview: true,
        will_happen: [
          `Request a place in "${s.title}" at ${s.venue_name ?? "the venue"}.`,
          `Kick-off ${s.start_at}.`,
          `Fee: ${feeText}.`,
          "Your QR attendance pass unlocks when you become eligible.",
        ],
        warnings:
          spotsLeft === 0
            ? ["No seats currently available — you may be waitlisted."]
            : spotsLeft === 1
              ? ["Only one seat currently available — status can change before confirmation."]
              : [],
        next_action: "Call this tool again with confirm=true to request a place.",
      });
    }

    // No count-then-insert fallback. The RPC locks the session row, rechecks
    // lifecycle after any wait, rejects kicked/locked joins, and atomically
    // chooses joined versus waitlist. Preview counts cannot authorize a write.
    const { data: status, error: joinError } = await sb.rpc("join_session", {
      _session_id: session_id,
    });
    if (joinError) {
      const message = joinError.message ?? "";
      if (/closed|ended/i.test(message))
        return errorResult("This session is closed or has ended.", "session_closed");
      if (/locked/i.test(message))
        return errorResult("Joins are locked for this session.", "joins_locked");
      if (/kicked|removed/i.test(message))
        return errorResult("You were removed from this session.", "kicked");
      return errorResult("Could not join — please try again from the app.", "join_failed");
    }
    if (status === "waitlist")
      return jsonResult({
        ok: true,
        joined: false,
        waitlisted: true,
        status,
        message: `You're on the waitlist for "${s.title}". We'll let you know if a seat opens.`,
      });
    if (status === "joined" || status === "attended")
      return jsonResult({
        ok: true,
        joined: true,
        status,
        message: `You're in "${s.title}". Your QR attendance pass unlocks when eligible.`,
      });
    return errorResult(
      "Could not confirm your place — please try again from the app.",
      "join_failed",
    );
  },
});
