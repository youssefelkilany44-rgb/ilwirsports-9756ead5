/**
 * Branded rank share card (1200×630 SVG).
 * Public OG endpoint — anyone with the link can render. Wrapped with the
 * shared OG fallback for caching + graceful degradation.
 *
 * Usage:
 *   /api/public/og/rank/<userId>?board=xp&period=weekly&scope=global
 */
import { createFileRoute } from "@tanstack/react-router";
import { withOgFallback } from "@/lib/og-fallback.server";

function esc(s: string) {
  return String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

const BOARD_LABEL: Record<string, string> = {
  xp: "XP",
  sessions_hosted: "Sessions Hosted",
  attendance: "Attendance",
  mvp: "MVPs",
  goals: "Top Scorers",
  assists: "Top Assists",
  streak: "Streak",
};
const PERIOD_LABEL: Record<string, string> = {
  weekly: "This Week",
  monthly: "This Month",
  all_time: "All-Time",
};

export const Route = createFileRoute("/api/public/og/rank/$userId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const url = new URL(request.url);
        const board = (url.searchParams.get("board") ?? "xp").toLowerCase();
        const period = (url.searchParams.get("period") ?? "all_time").toLowerCase();
        const scopeType = (url.searchParams.get("scope") ?? "global").toLowerCase();
        const scopeValue = url.searchParams.get("scope_value") ?? "all";

        return withOgFallback(
          async () => {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const [{ data: entry }, { data: profile }] = await Promise.all([
              supabaseAdmin
                .from("leaderboard_entries")
                .select("rank, score")
                .eq("user_id", params.userId)
                .eq("board_type", board)
                .eq(
                  "period",
                  period === "weekly" || period === "monthly" || period === "all_time"
                    ? period
                    : "all_time",
                )
                .eq("scope_type", scopeType)
                .eq("scope_value", scopeValue)
                .maybeSingle(),
              supabaseAdmin
                .from("profiles")
                .select("display_name, username, is_public")
                .eq("id", params.userId)
                .maybeSingle(),
            ]);

            const visible = profile?.is_public === true;
            const player = visible
              ? (profile?.display_name ?? profile?.username ?? "ILWIR Athlete")
              : "ILWIR Athlete";
            // Only public profiles disclose rank/score on the shareable card.
            const isPublic = profile?.is_public === true;
            const rank = isPublic ? (entry?.rank ?? null) : null;
            const score = isPublic && entry?.score ? Number(entry.score) : null;
            const boardLabel = BOARD_LABEL[board] ?? "Leaderboard";
            const periodLabel = PERIOD_LABEL[period] ?? "All-Time";
            const accent =
              rank === 1 ? "#d4a24c" : rank === 2 ? "#cbd5d1" : rank === 3 ? "#b45309" : "#7fc8a9";
            const rankLine = rank ? `#${rank}` : "Unranked";
            const unit = board === "xp" ? "XP" : board === "streak" ? "DAYS" : "";

            return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/>
      <stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="38%" r="55%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#halo)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" text-anchor="middle">
    <text x="600" y="115" font-size="18" letter-spacing="10" fill="#7fc8a9" font-weight="700">ILWIR · LEADERBOARDS</text>
    <text x="600" y="270" font-size="180" font-weight="900" fill="${accent}">${esc(rankLine)}</text>
    <text x="600" y="335" font-size="26" letter-spacing="6" fill="#cbd5d1" font-weight="700">${esc(boardLabel.toUpperCase())} · ${esc(periodLabel.toUpperCase())}</text>
    ${
      score !== null
        ? `<text x="600" y="420" font-size="36" font-weight="800" fill="#f5f1e8">${Math.round(score).toLocaleString()} ${esc(unit)}</text>`
        : ""
    }
    <text x="600" y="510" font-size="32" font-weight="700" fill="#f5f1e8">${esc(player)}</text>
    <text x="600" y="595" font-size="16" letter-spacing="6" fill="#d4a24c" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
          },
          { cacheControl: "public, max-age=300, s-maxage=900" },
        );
      },
    },
  },
});
