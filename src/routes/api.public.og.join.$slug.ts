/**
 * Cinematic OG card for `/join/<slug>` — premium invite landing.
 * Resolves slug → session for context; falls back gracefully on miss.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { withOgFallback } from "@/lib/og-fallback.server";

function escapeXml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
function clip(s: string, n: number) {
  return !s ? "" : s.length > n ? s.slice(0, n - 1) + "…" : s;
}
function fmt(iso: string | null) {
  if (!iso) return "Date TBC";
  return (
    new Date(iso).toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

export const Route = createFileRoute("/api/public/og/join/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) =>
        withOgFallback(async () => {
          let title = "You're invited";
          let venue = "";
          let when = "";
          const { data: s } = await supabaseAdmin
            .from("sessions")
            .select("title, start_at, venue_name")
            .eq("slug", params.slug)
            .eq("visibility", "public")
            // A cancelled session is hidden from signed-out visitors everywhere
            // else; its share card must not keep showing title, time and venue.
            .neq("status", "cancelled")
            .maybeSingle();
          if (s) {
            title = clip(s.title ?? title, 50);
            venue = clip(s.venue_name ?? "", 50);
            when = fmt(s.start_at);
          }

          return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/><stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="gold" cx="80%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#d4a24c" stop-opacity="0.5"/><stop offset="100%" stop-color="#d4a24c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="emerald" cx="15%" cy="85%" r="55%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.5"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#gold)"/>
  <rect width="1200" height="630" fill="url(#emerald)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" fill="#f5f1e8">
    <text x="80" y="120" font-size="22" letter-spacing="6" fill="#d4a24c" font-weight="700">ILWIR · INVITED</text>
    <text x="80" y="220" font-size="56" font-weight="800">You're invited</text>
    <text x="80" y="300" font-size="44" font-weight="700" fill="#7fc8a9">${escapeXml(title)}</text>
    ${when ? `<text x="80" y="370" font-size="26" fill="#cbd5d1">🗓  ${escapeXml(when)}</text>` : ""}
    ${venue ? `<text x="80" y="420" font-size="26" fill="#cbd5d1">📍 ${escapeXml(venue)}</text>` : ""}
    <g transform="translate(80, 510)">
      <rect width="280" height="56" rx="28" fill="#d4a24c"/>
      <text x="140" y="36" font-size="20" font-weight="800" fill="#0a1612" text-anchor="middle" letter-spacing="3">ACCEPT INVITE</text>
    </g>
    <text x="1120" y="590" font-size="18" letter-spacing="5" fill="#7fc8a9" text-anchor="end" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
        }),
    },
  },
});
