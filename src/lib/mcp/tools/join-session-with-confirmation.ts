import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "join_session_with_confirmation",
  title: "Ask ILWIR: join session (with confirmation)",
  description:
    "Two-step join. Call with confirm=false first to preview what will happen. Call with confirm=true to actually join. Never joins silently.",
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
        "id, title, start_at, venue_name, city, fee_cents, currency, capacity, status, host_id, joins_locked",
      )
      .eq("id", session_id)
      .maybeSingle();
    if (error || !s) return errorResult("Session not available.", "not_found");
    if ((s as any).status === "cancelled")
      return errorResult("This session has been cancelled.", "cancelled");
    if ((s as any).joins_locked)
      return errorResult("Joins are locked for this session.", "joins_locked");
    if ((s as any).host_id === userId)
      return errorResult("You're the host — you're already in.", "is_host");

    const { data: parts } = await sb
      .from("session_participants")
      .select("user_id, status")
      .eq("session_id", session_id);
    const active = (parts ?? []).filter((p: any) => p.status !== "cancelled");
    const already = active.find((p: any) => p.user_id === userId);
    if (already)
      return jsonResult({
        ok: true,
        already_joined: true,
        message: "You're already in this session.",
      });
    const spotsLeft = Math.max(0, ((s as any).capacity ?? 0) - active.length);
    const feeText =
      (s as any).fee_cents === 0
        ? "Free"
        : `${(((s as any).fee_cents ?? 0) / 100).toFixed(2)} ${(s as any).currency ?? ""}`.trim();

    if (!confirm) {
      return jsonResult({
        preview: true,
        will_happen: [
          `Reserve 1 spot in "${(s as any).title}" at ${(s as any).venue_name ?? "the venue"}.`,
          `Kick-off ${(s as any).start_at}.`,
          `Fee: ${feeText}.`,
          "You'll receive a QR code for check-in.",
        ],
        warnings:
          spotsLeft <= 1
            ? ["Only 1 spot left — confirm quickly."]
            : spotsLeft === 0
              ? ["No spots left — join may fail."]
              : [],
        next_action: "Call this tool again with confirm=true to join.",
      });
    }
    if (spotsLeft <= 0) return errorResult("Session is full.", "full");
    const { error: insErr } = await sb
      .from("session_participants")
      .insert({ session_id, user_id: userId, status: "joined" });
    if (insErr)
      return errorResult("Could not join — please try again from the app.", "join_failed");
    return jsonResult({
      ok: true,
      joined: true,
      message: `You're in "${(s as any).title}". Save your QR check-in.`,
    });
  },
});
