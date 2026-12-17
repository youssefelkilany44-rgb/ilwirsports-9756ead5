import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function clip(s: string, n: number) {
  if (!s) return "";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

/** Sessions are played in Malaysia — kickoff is always shown in MYT. */
function formatDate(iso: string | null): string {
  if (!iso) return "Date TBC";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date TBC";
  return (
    new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kuala_Lumpur",
    }).format(d) + " MYT"
  );
}

export const Route = createFileRoute("/api/public/og/session/$sessionId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { sessionId } = params;
        let title = "ILWIR Session";
        let venue = "";
        let when = "";
        let players = "";

        try {
          const { data: s } = await supabaseAdmin
            .from("sessions")
            .select("title, start_at, venue_name, capacity")
            .eq("id", sessionId)
            .eq("visibility", "public")
            // A cancelled session is hidden from signed-out visitors everywhere
            // else; its share card must not keep showing title, time and venue.
            .neq("status", "cancelled")
            .maybeSingle();
          if (s) {
            title = clip(s.title ?? title, 60);
            venue = clip(s.venue_name ?? "", 50);
            when = formatDate(s.start_at);
            const { count } = await supabaseAdmin
              .from("session_participants")
              .select("user_id", { count: "exact", head: true })
              .eq("session_id", sessionId)
              .in("status", ["joined", "attended"]);
            players = s.capacity
              ? `${count ?? 0} / ${s.capacity} players`
              : `${count ?? 0} players`;
          }
        } catch {
          // fallback to generic
        }

        const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/>
      <stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="emerald" cx="20%" cy="20%" r="60%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="gold" cx="85%" cy="90%" r="55%">
      <stop offset="0%" stop-color="#d4a24c" stop-opacity="0.4"/>
      <stop offset="100%" stop-color="#d4a24c" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#emerald)"/>
  <rect width="1200" height="630" fill="url(#gold)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" fill="#f5f1e8">
    <text x="80" y="120" font-size="22" letter-spacing="6" fill="#7fc8a9" font-weight="700">ILWIR · SESSION</text>
    <text x="80" y="240" font-size="68" font-weight="800">${escapeXml(title)}</text>
    <g transform="translate(80, 320)">
      <text font-size="28" fill="#d4a24c" font-weight="700">${escapeXml(when)}</text>
    </g>
    ${
      venue
        ? `<g transform="translate(80, 380)">
      <text font-size="26" fill="#cbd5d1">📍 ${escapeXml(venue)}</text>
    </g>`
        : ""
    }
    ${
      players
        ? `<g transform="translate(80, 440)">
      <text font-size="26" fill="#cbd5d1">👥 ${escapeXml(players)}</text>
    </g>`
        : ""
    }
    <g transform="translate(80, 550)">
      <rect width="220" height="56" rx="28" fill="#10b981"/>
      <text x="110" y="36" font-size="20" font-weight="800" fill="#020604" text-anchor="middle" letter-spacing="3">JOIN THE SQUAD</text>
    </g>
    <text x="1120" y="590" font-size="20" fill="#7fc8a9" text-anchor="end" letter-spacing="4" font-weight="700">ILWIR.APP</text>
  </g>
</svg>`;

        return new Response(svg, {
          headers: {
            "content-type": "image/svg+xml; charset=utf-8",
            "cache-control": "public, max-age=300, s-maxage=600",
          },
        });
      },
    },
  },
});
