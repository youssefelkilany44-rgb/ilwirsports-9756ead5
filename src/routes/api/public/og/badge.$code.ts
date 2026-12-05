/**
 * Branded badge share card (1200×630 SVG).
 * Public — anyone with the link can render. Wraps with the same fallback
 * + caching pattern as the rest of our OG endpoints so crawlers never get
 * a broken image.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withOgFallback } from "@/lib/og-fallback.server";

function esc(s: string) {
  return String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

const TIER_COLOR: Record<string, string> = {
  platinum: "#e5e7eb",
  gold: "#d4a24c",
  silver: "#cbd5d1",
  bronze: "#b45309",
};

export const Route = createFileRoute("/api/public/og/badge/$code")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const url = new URL(request.url);
        const player = url.searchParams.get("player") || "ILWIR Athlete";
        const code = params.code;

        return withOgFallback(
          async () => {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data } = await supabaseAdmin
              .from("achievements")
              .select("code,title,description,tier,rarity_tier,rarity_pct,is_hidden")
              .eq("code", code)
              .maybeSingle();

            // Hidden achievements are a secret until unlocked (the table's own
            // RLS reads are authenticated-only). This public, unauthenticated
            // endpoint must not reveal their title, tier or rarity: render a
            // hidden code exactly like an unknown one.
            const visible = data && !data.is_hidden ? data : null;

            const title = visible?.title ?? "Achievement";
            const desc = visible?.description ?? "";
            const tier = (visible?.tier as string) ?? "bronze";
            const tierColor = TIER_COLOR[tier] ?? "#d4a24c";
            const rarityTier = (visible?.rarity_tier as string) ?? "common";
            const rarityPct = visible?.rarity_pct ?? null;

            return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/>
      <stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="38%" r="55%">
      <stop offset="0%" stop-color="${tierColor}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${tierColor}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#halo)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" text-anchor="middle">
    <text x="600" y="120" font-size="18" letter-spacing="10" fill="#7fc8a9" font-weight="700">ILWIR · ACHIEVEMENT</text>
    <circle cx="600" cy="250" r="90" fill="none" stroke="${tierColor}" stroke-width="4" stroke-opacity="0.6"/>
    <text x="600" y="278" font-size="76" fill="${tierColor}">🏅</text>
    <text x="600" y="395" font-size="58" font-weight="800" fill="#f5f1e8">${esc(title)}</text>
    <text x="600" y="438" font-size="22" fill="#cbd5d1">${esc(desc).slice(0, 80)}</text>
    <text x="600" y="500" font-size="20" letter-spacing="4" fill="${tierColor}" font-weight="700">
      ${esc(tier.toUpperCase())}${rarityPct !== null ? ` · ${esc(rarityTier.toUpperCase())} · ${rarityPct}% OF PLAYERS` : ""}
    </text>
    <text x="600" y="560" font-size="24" font-weight="700" fill="#f5f1e8">${esc(player)}</text>
    <text x="600" y="600" font-size="16" letter-spacing="6" fill="#d4a24c" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
          },
          { cacheControl: "public, max-age=300, s-maxage=900" },
        );
      },
    },
  },
});
