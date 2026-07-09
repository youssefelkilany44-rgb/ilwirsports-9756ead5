import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_match_day_checklist",
  title: "Ask ILWIR: match-day checklist",
  description: "Baby-step checklist for a session: arrival time, venue directions, fee reminder, QR check-in, prayer/mosque note, kit to bring, and the ILWIR player pledge.",
  inputSchema: { session_id: z.string().uuid() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data: s } = await sb
      .from("sessions")
      .select("id, title, start_at, venue_name, venue_address, city, fee_cents, currency, lat, lng")
      .eq("id", session_id)
      .maybeSingle();
    if (!s) return errorResult("Session not found.", "not_found");
    const start = new Date((s as any).start_at);
    const arriveBy = new Date(start.getTime() - 15 * 60_000).toISOString();
    const fee = (s as any).fee_cents === 0 ? "Free entry." : `Bring fee: ${(((s as any).fee_cents ?? 0) / 100).toFixed(2)} ${(s as any).currency ?? ""}`.trim();
    const address = [(s as any).venue_name, (s as any).venue_address, (s as any).city].filter(Boolean).join(", ");
    const mapsUrl = (s as any).lat && (s as any).lng
      ? `https://www.openstreetmap.org/?mlat=${(s as any).lat}&mlon=${(s as any).lng}#map=18/${(s as any).lat}/${(s as any).lng}`
      : null;
    return jsonResult({
      session_id,
      checklist: [
        { step: "Arrive by", value: arriveBy, note: "15 minutes before kick-off." },
        { step: "Venue", value: address, directions_url: mapsUrl },
        { step: "Fee", value: fee },
        { step: "QR check-in", value: "Open ILWIR → your session → Show QR at the venue." },
        { step: "Prayer", value: "Check nearest mosque and prayer times in the ILWIR Deen tab before you head out." },
        { step: "Kit", value: "Modest kit, water, indoor/outdoor shoes for the sport." },
      ],
      player_pledge: "No ego. Iman · Leadership · Workrate · Ikhlas · Respect. Leave the court better than you found it.",
    });
  },
});
