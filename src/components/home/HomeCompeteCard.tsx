/**
 * HomeCompeteCard — Compete arena entry on the home feed.
 * Premium emerald gradient card surfacing live + open Flex League seasons.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthReady } from "@/hooks/use-user-id";

export function HomeCompeteCard() {
  const { user, isReady } = useAuthReady();
  const { data } = useQuery({
    // Gated: league_seasons has no anon SELECT policy (contains draft/private
    // organizer data). For signed-out visitors we render the "New ladders
    // dropping soon" fallback instead of issuing an unauthenticated request.
    enabled: isReady && !!user,
    queryKey: ["home-compete-counts", user?.id ?? null],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: seasons } = await supabase
        .from("league_seasons")
        .select("id, status, league:leagues!inner(format)")
        .in("status", ["open", "active"]);
      const flex = (seasons ?? []).filter((s: any) =>
        ["flex_singles", "flex_doubles"].includes(s.league?.format),
      );
      const liveCount = flex.filter((s: any) => s.status === "active").length;
      const openCount = flex.filter((s: any) => s.status !== "active").length;
      return { liveCount, openCount, total: flex.length };
    },
  });


  const total = data?.total ?? 0;

  return (
    <Link
      to="/compete"
      className="group relative mx-5 mt-3 block overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-[oklch(0.14_0.04_158)] via-card to-[oklch(0.12_0.03_155)] shadow-[0_8px_32px_-8px_oklch(0.45_0.16_160_/_0.35)] transition-all hover:border-emerald-core/70 hover:shadow-[0_12px_40px_-8px_oklch(0.45_0.16_160_/_0.5)] hover:-translate-y-0.5 active:scale-[0.98]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        <div
          className="absolute -right-8 -top-8 h-32 w-32 rotate-12 rounded-full blur-3xl"
          style={{ background: "oklch(0.45 0.16 160 / 0.18)" }}
        />
      </div>

      <div className="relative p-5">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          <span aria-hidden>⚡</span> Compete
        </p>

        <h3 className="mt-1.5 font-display text-[22px] font-black leading-[1.05] text-pearl">
          Leagues · Tournaments · Ladder
        </h3>
        <p className="mt-1 text-[12px] text-mist/80 leading-relaxed">
          Climb divisions. Win cups. Earn your ring.
        </p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {total > 0 && data!.liveCount > 0 && (
              <span className="rounded-full bg-emerald-glow/15 px-2.5 py-1 text-[11px] font-bold text-emerald-glow">
                {data!.liveCount} live
              </span>
            )}
            {total > 0 && data!.openCount > 0 && (
              <span className="rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-bold text-gold">
                {data!.openCount} open
              </span>
            )}
            {total === 0 && (
              <span className="text-[10px] uppercase tracking-wider text-mist/60">
                New ladders dropping soon
              </span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx shadow-[0_4px_16px_-4px_oklch(0.45_0.16_160_/_0.5)] transition-transform group-hover:scale-105">
            Enter the arena
            <span aria-hidden>→</span>
          </span>
        </div>

        <div className="mt-4 flex items-center gap-2 border-t border-emerald-core/15 pt-3">
          {["Flex Ladder", "Team Leagues", "Tournaments"].map((label, i) => (
            <div
              key={label}
              className="flex flex-1 items-center gap-1.5 rounded-xl border border-emerald-core/20 bg-emerald-core/5 px-2.5 py-1.5"
            >
              <span className="text-[13px]" aria-hidden>
                {["🎾", "⚽", "🏆"][i]}
              </span>
              <span className="text-[10px] font-semibold text-pearl/70">{label}</span>
            </div>
          ))}
        </div>
      </div>
    </Link>
  );
}
