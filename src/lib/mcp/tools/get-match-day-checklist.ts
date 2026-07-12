import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { prayerContextFor } from "./_prayer-context";

export default defineTool({
  name: "get_match_day_checklist",
  title: "Ask ILWIR: match-day checklist",
  description:
    "Baby-step checklist for a session: arrival time, venue directions, fee reminder, QR check-in status, Qibla + nearest mosque, kit to bring, and the ILWIR player pledge.",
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
    const { data: mine } = await sb
      .from("session_participants")
      .select("status, attended_at")
      .eq("session_id", session_id)
      .eq("user_id", ctx.getUserId() ?? "")
      .maybeSingle();
    const start = new Date((s as any).start_at);
    const arriveBy = new Date(start.getTime() - 15 * 60_000).toISOString();
    const fee =
      (s as any).fee_cents === 0
        ? "Free entry."
        : `Bring fee: ${(((s as any).fee_cents ?? 0) / 100).toFixed(2)} ${(s as any).currency ?? ""}`.trim();
    const address = [(s as any).venue_name, (s as any).venue_address, (s as any).city]
      .filter(Boolean)
      .join(", ");
    const mapsUrl =
      (s as any).lat && (s as any).lng
        ? `https://www.openstreetmap.org/?mlat=${(s as any).lat}&mlon=${(s as any).lng}#map=18/${(s as any).lat}/${(s as any).lng}`
        : null;
    const prayer = await prayerContextFor((s as any).lat, (s as any).lng);

    const checkedIn = !!(mine as any)?.attended_at;
    const qrStep = !mine
      ? {
          step: "QR check-in",
          value:
            "You haven't joined this session yet — join first, then scan your QR at the venue.",
        }
      : checkedIn
        ? { step: "QR check-in", value: `Done — checked in at ${(mine as any).attended_at}.` }
        : {
            step: "QR check-in",
            value: "Open ILWIR → your session → Show QR at the venue.",
            next_step: "Scan on arrival to unlock XP and validation.",
          };

    const whereNext = !mine
      ? "Join the session, then follow this checklist top-to-bottom."
      : checkedIn
        ? "You're set. Focus on the game."
        : `Head to ${address || "the venue"} — arrive by ${arriveBy}, then scan your QR.`;

    return jsonResult({
      session_id,
      checklist: [
        { step: "Arrive by", value: arriveBy, note: "15 minutes before kick-off." },
        { step: "Venue", value: address, directions_url: mapsUrl },
        { step: "Fee", value: fee },
        qrStep,
        {
          step: "Prayer",
          value: prayer.note,
          qibla_deg: prayer.qibla?.bearing_deg ?? null,
          qibla_compass: prayer.qibla?.compass ?? null,
          nearest_mosque: prayer.mosque?.found
            ? {
                name: prayer.mosque.name,
                distance_m: prayer.mosque.distance_m,
                osm_url: prayer.mosque.osm_url,
              }
            : null,
        },
        { step: "Kit", value: "Modest kit, water, indoor/outdoor shoes for the sport." },
      ],
      where_to_go_next: whereNext,
      player_pledge:
        "No ego. Iman · Leadership · Workrate · Ikhlas · Respect. Leave the court better than you found it.",
    });
  },
});
