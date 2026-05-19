/**
 * Cinematic OG/Twitter share card for `/u/<handle>`.
 *
 * Emerald-glow glassmorphism on midnight, with the player's display
 * name centered. Returns SVG (Twitter, WhatsApp, iMessage, LinkedIn,
 * Telegram all render SVG share cards reliably at 1200×630).
 */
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

export const Route = createFileRoute("/api/public/og/user/$handle")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const handle = params.handle.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 32);
        let displayName = handle;
        let tier: string | null = null;
        try {
          const { data: p } = await supabaseAdmin
            .from("profiles")
            .select("display_name, handle, verification_tier")
            .eq("handle", handle)
            .maybeSingle();
          if (p) {
            displayName = clip(p.display_name ?? p.handle ?? handle, 40);
            tier = (p as { verification_tier?: string | null }).verification_tier ?? null;
          }
        } catch { /* fallback */ }

        const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/>
      <stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="35%" r="55%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" fill="#f5f1e8" text-anchor="middle">
    <text x="600" y="180" font-size="22" letter-spacing="8" fill="#7fc8a9" font-weight="700">ILWIR · PLAYER</text>
    <circle cx="600" cy="300" r="68" fill="none" stroke="#10b981" stroke-width="3" opacity="0.7"/>
    <text x="600" y="318" font-size="56" font-weight="800" fill="#d4a24c">@${escapeXml(handle)}</text>
    <text x="600" y="420" font-size="42" font-weight="700">${escapeXml(displayName)}</text>
    ${tier ? `<text x="600" y="470" font-size="20" letter-spacing="5" fill="#7fc8a9" font-weight="700">${escapeXml(tier.toUpperCase())} VERIFIED</text>` : ""}
    <text x="600" y="560" font-size="18" letter-spacing="6" fill="#cbd5d1">NO EGO · JUST ILWIR</text>
    <text x="600" y="600" font-size="16" letter-spacing="4" fill="#7fc8a9" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
        return new Response(svg, {
          headers: {
            "content-type": "image/svg+xml; charset=utf-8",
            "cache-control": "public, max-age=600, s-maxage=1800",
          },
        });
      },
    },
  },
});
