/**
 * Weekly Top Movers — a horizontally scrollable rail on the home feed
 * showing the players climbing the weekly XP global leaderboard fastest.
 * Reuses the existing precomputed `leaderboard_entries` snapshot; no new
 * schema. Cinematic, premium, mobile-first; respects ILWIR's static-motion
 * policy (no looping animations).
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowUp, TrendingUp } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getTopMovers, type TopMover } from "@/lib/leaderboards.functions";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";
import { ScrollableRail } from "@/components/home/ScrollableRail";

// PlayerChip exception: vertical 160px card (avatar-on-top, centered name/rank/XP
// stack). PlayerChip is a horizontal row primitive; migrating here would break
// the rail axis. See PlayerChip.tsx "Documented exceptions" block.
function MoverCard({ m }: { m: TopMover }) {
  return (
    <Link
      to="/leaderboards"
      className="flex w-[160px] shrink-0 snap-start flex-col items-center gap-2 rounded-2xl border border-border bg-card p-3 text-center transition hover:border-emerald-glow/50"
    >
      <AvatarTier
        userId={m.user_id}
        avatarUrl={m.avatar_url}
        displayName={m.display_name ?? "Player"}
        tier={asDisplayTier(m.display_tier)}
        size={56}
      />
      <p className="line-clamp-1 text-[12px]">
        <TierName name={m.display_name ?? "Player"} tier={m.display_tier} fallbackColor="text-pearl" verified={m.is_verified} verifiedSize="xs" />
      </p>
      <div className="flex items-center justify-center gap-1.5">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-glow/15 text-[10px] font-bold text-emerald-glow">
          {m.rank}
        </span>
        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-glow/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-glow">
          <ArrowUp className="h-2.5 w-2.5" />
          {m.delta}
        </span>
      </div>
      <p className="text-[10px] text-mist tabular-nums">
        {Math.round(m.score).toLocaleString()} XP
      </p>
    </Link>
  );
}

export function HomeTopMoversRail() {
  const { user } = useAuth();
  const fn = useServerFn(getTopMovers);
  const { data } = useQuery({
    queryKey: ["home-top-movers", user?.id],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 60_000,
  });
  const movers: TopMover[] = Array.isArray(data)
    ? data
    : Array.isArray((data as any)?.movers)
      ? (data as any).movers
      : [];
  if (movers.length === 0) return null;

  return (
    <section className="mt-8">
      <header className="mx-5 mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            <TrendingUp className="h-3 w-3" /> Top Movers
          </p>
          <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
            Climbing fastest this week
          </h2>
          <span aria-hidden className="mt-1.5 block h-px w-10 rounded-full bg-gradient-emerald" />
        </div>
        <Link
          to="/leaderboards"
          className="shrink-0 rounded-full border border-border bg-card px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
        >
          All ranks
        </Link>
      </header>
      <ScrollableRail
        ariaLabel="Top movers this week"
        storageKey="scrollable-rail-top-movers"
        className="flex snap-x snap-mandatory touch-pan-x items-stretch gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth px-5 pb-3 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {movers.map((m) => (
          <MoverCard key={m.user_id} m={m} />
        ))}
      </ScrollableRail>
    </section>
  );
}
