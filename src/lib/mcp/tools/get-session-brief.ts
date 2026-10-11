import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { prayerContextFor } from "./_prayer-context";

export default defineTool({
  name: "get_session_brief",
  title: "Ask ILWIR: session brief",
  description:
    "Baby-step brief for a session: what, when, where, host, fee, spots left, QR check-in status, prayer/mosque note, and the next best action.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data: s, error } = await sb
      .from("sessions")
      .select(
        "id, title, sport_id, start_at, end_at, venue_name, venue_address, city, fee_cents, currency, capacity, host_id, status, visibility, description, min_skill, access, lat, lng, sports(name)",
      )
      .eq("id", session_id)
      .maybeSingle();
    if (error) return errorResult("Could not load session.", "session_read_failed");
    if (!s) return errorResult("Session not found or not visible to you.", "not_found");
    const { data: parts } = await sb
      .from("session_participants")
      .select("user_id, status, attended_at")
      .eq("session_id", session_id);
    const joined = (parts ?? []).filter((p: any) => p.status !== "cancelled").length;
    const mine = (parts ?? []).find((p: any) => p.user_id === ctx.getUserId());
    const spotsLeft = Math.max(0, ((s as any).capacity ?? 0) - joined);
    const feeText =
      (s as any).fee_cents === 0
        ? "Free"
        : `${(((s as any).fee_cents ?? 0) / 100).toFixed(2)} ${(s as any).currency ?? ""}`.trim();
    const checkedIn = !!mine?.attended_at;
    const prayer = await prayerContextFor((s as any).lat, (s as any).lng);

    // The brief must follow the clock: a finished or cancelled session never
    // gets "arrive early" or "confirm to join" (live 2026-10-12).
    const startMs = Date.parse((s as any).start_at ?? "");
    const endMs = Date.parse((s as any).end_at ?? "") || (startMs ? startMs + 2 * 3_600_000 : NaN);
    const cancelled = (s as any).status === "cancelled";
    const ended =
      !cancelled && ((s as any).status === "completed" || (Number.isFinite(endMs) && endMs < Date.now()));

    const qrStatus = cancelled || (ended && !checkedIn)
      ? {
          checked_in: false,
          status: cancelled ? "cancelled" : "ended",
          message: cancelled ? "This session was cancelled — there is nothing to check in to." : "This session has ended; check-in is closed.",
        }
      : !mine
      ? {
          checked_in: false,
          status: "not_joined",
          message: "Join the session first — you can't check in yet.",
        }
      : checkedIn
        ? {
            checked_in: true,
            status: "checked_in",
            checked_in_at: mine.attended_at,
            message: "You're checked in. Have a great session.",
          }
        : {
            checked_in: false,
            status: "pending",
            message: "Open ILWIR → your session → Show QR at the venue to check in.",
          };

    const nextAction = cancelled
      ? "This session was cancelled. Find another nearby session."
      : ended
        ? checkedIn
          ? "This session has ended — thanks for playing. Check the recap for results."
          : "This session has ended. Find another nearby session."
        : !mine
      ? spotsLeft > 0
        ? "Spot available — confirm to join."
        : "Session is full. Try another nearby session."
      : checkedIn
        ? "You're checked in. Focus on the game. Leave the court better than you found it."
        : "You're in. Save your QR check-in, arrive 15 min early, and scan at the venue.";

    return jsonResult({
      session: s,
      spots_left: spotsLeft,
      joined: !!mine,
      fee_text: feeText,
      qr_check_in: qrStatus,
      prayer,
      brief: {
        what: `${(s as any).sports?.name ?? "Session"} — ${(s as any).title}`,
        when: (s as any).start_at,
        where:
          `${(s as any).venue_name ?? ""}${(s as any).city ? `, ${(s as any).city}` : ""}`.trim(),
        fee: feeText,
        spots: `${spotsLeft} of ${(s as any).capacity ?? "?"} left`,
        access: (s as any).access ?? "public",
        prayer: prayer.note,
      },
      where_to_go_next: nextAction,
      next_action: nextAction,
    });
  },
});
