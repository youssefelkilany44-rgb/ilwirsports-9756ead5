/**
 * HomeCompeteCard — surfaces Flex Leagues on the home feed.
 * Public-friendly card; counts active flex seasons and links to /compete.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Swords, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function HomeCompeteCard() {
  const { data } = useQuery({
    queryKey: ["home-compete-counts"],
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
      className="group relative block overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-emerald-glow/[0.08] via-card to-card p-4 hover:border-emerald-glow/40 transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow flex items-center gap-1.5">
            <Swords className="size-3" /> Compete
          </p>
          <h3 className="font-display text-base font-bold text-pearl mt-1">Flex Leagues</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
            Climb the ladder on your schedule. Propose matches, attend, rate up.
          </p>
          {total > 0 ? (
            <div className="mt-2 flex items-center gap-2 text-[11px]">
              {data!.liveCount > 0 && (
                <span className="rounded-full bg-emerald-glow/15 px-2 py-0.5 font-semibold text-emerald-glow">
                  {data!.liveCount} live
                </span>
              )}
              {data!.openCount > 0 && (
                <span className="rounded-full bg-gold/15 px-2 py-0.5 font-semibold text-gold">
                  {data!.openCount} open
                </span>
              )}
            </div>
          ) : (
            <p className="mt-2 text-[10px] uppercase tracking-wider text-muted-foreground">New ladders dropping soon</p>
          )}
        </div>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground mt-1 group-hover:text-pearl transition-colors" />
      </div>
    </Link>
  );
}
