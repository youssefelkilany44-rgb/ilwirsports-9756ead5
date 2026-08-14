/**
 * TopReferrersRail — public "Top Community Builders" rail.
 *
 * Reuses getTopCardReferrers (server fn, RLS-safe). Renders the top N
 * users by lifetime or this-month card-referrals. Static-premium: no
 * looping animations, only a shimmer skeleton while loading.
 */
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { useState } from "react";
import { getTopCardReferrers } from "@/lib/player-share.functions";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Mode = "month" | "all";

export function TopReferrersRail({
  defaultWindow = "all",
  limit = 10,
  title = "Top Community Builders",
  className,
}: {
  defaultWindow?: Mode;
  limit?: number;
  title?: string;
  className?: string;
}) {
  const [mode, setMode] = useState<Mode>(defaultWindow);
  const fetchTop = useServerFn(getTopCardReferrers);
  const q = useQuery({
    queryKey: ["top-card-referrers", mode, limit],
    queryFn: () => fetchTop({ data: { window: mode, limit } }),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const entries = q.data?.entries ?? [];

  return (
    <section className={cn("px-5", className)}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 font-display text-[12px] font-bold uppercase tracking-[0.22em] text-gold">
          <Trophy className="h-3.5 w-3.5" />
          {title}
        </h3>
        <div className="flex gap-1 rounded-full border border-white/10 bg-white/[0.03] p-0.5">
          {(["month", "all"] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition",
                mode === m ? "bg-gold/20 text-gold" : "text-foreground/60 hover:text-foreground",
              )}
            >
              {m === "month" ? "This Month" : "All-time"}
            </button>
          ))}
        </div>
      </div>

      {q.isLoading ? (
        <ul className="space-y-1.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="h-12 rounded-xl border border-white/5 bg-white/[0.02]" />
          ))}
        </ul>
      ) : entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-5 text-center text-[12px] text-foreground/55">
          No card-referrals yet. Share your card to climb the board.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {entries.map(
            (e: {
              userId: string;
              username: string;
              displayName: string;
              avatarUrl: string | null;
              referrals: number;
              rank: number;
            }) => (
              <li key={e.userId}>
                <Link
                  to="/u/$handle"
                  params={{ handle: e.username }}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 transition hover:bg-white/[0.06] active:scale-[0.99]"
                >
                  <div className="w-6 text-center font-display text-[12px] font-bold text-gold/80">
                    {e.rank}
                  </div>
                  {e.avatarUrl ? (
                    <img
                      src={e.avatarUrl}
                      alt=""
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-white/10"
                    />
                  ) : (
                    <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/20 text-[11px] font-bold text-emerald-glow">
                      {(e.displayName?.[0] ?? "?").toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-foreground">
                      {e.displayName}
                    </p>
                    <p className="truncate font-mono text-[10px] uppercase tracking-[0.16em] text-mist">
                      @{e.username}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[11px] font-bold text-gold">
                    <DiamondIcon className="h-3 w-3" />
                    {e.referrals}
                  </div>
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
