import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";

/**
 * Spec 017 FR-017-24 — the host takes their own playing spot.
 * Uses the same locked `join_session` RPC every player uses (capacity,
 * lifecycle and waitlist rules apply), with the caller's own token, so the
 * host's roster row and check-in QR are created exactly like a joiner's.
 */
export default defineTool({
  name: "host_seat_myself",
  title: "Host: put me on the roster (I'm playing)",
  description:
    "For the session's HOST: add yourself to the roster as a player (takes one spot, gives you your own check-in QR). Use when the host says they are playing but host_get_roster shows host_on_roster=false. Not for other players.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const userId = ctx.getUserId() as string;
    const sb = supabaseForUser(ctx) as any;
    const { data: s } = await sb.from("sessions").select("id, host_id, title, slug").eq("id", session_id).maybeSingle();
    if (!s) return errorResult("Session not found.", "not_found");
    if (s.host_id !== userId) return errorResult("Only the host can use this. Players join with join_session_with_confirmation.", "forbidden");
    const { data: mine } = await sb
      .from("session_participants")
      .select("status")
      .eq("session_id", session_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (mine && ["joined", "attended"].includes(mine.status)) {
      return jsonResult({ ok: true, already_on_roster: true, status: mine.status }, "host_seat");
    }
    const { data: status, error } = await sb.rpc("join_session", { _session_id: session_id });
    if (error) return errorResult(`Couldn't add you: ${error.message}`, "join_failed");
    await sb.from("sessions").update({ include_host: true }).eq("id", session_id).eq("host_id", userId);
    return jsonResult(
      {
        ok: true,
        status,
        message: status === "waitlist" ? "The session is full — you're on the waitlist." : `You're on the roster for "${s.title}".`,
        session_link: `https://ilwirsports.app/sessions/${session_id}`,
      },
      "host_seat",
    );
  },
});
