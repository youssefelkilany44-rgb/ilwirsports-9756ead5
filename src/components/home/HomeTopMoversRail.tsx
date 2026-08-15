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
import { motion } from "framer-motion";
import { useAuth } from "@/lib/auth";
import { getTopMovers, type TopMover } from "@/lib/leaderboards.functions";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";
import { ScrollableRail } from "@/components/home/ScrollableRail";
import { CarouselDeniedNotice, isPermissionError } from "@/components/home/CarouselDeniedNotice";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { useI18n } from "@/lib/i18n";

const MotionLink = motion(Link);

// PlayerChip exception: vertical 160px card (avatar-on-top, centered name/rank/XP
// stack). PlayerChip is a horizontal row primitive; migrating here would break
// the rail axis. See PlayerChip.tsx "Documented exceptions" block.
function MoverCard({ m }: { m: TopMover }) {
  const { reduced } = useMotionPreference();
  const { t, locale } = useI18n();
  return (
    <MotionLink
      to="/leaderboards"
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      style={{
        boxShadow:
          "0 10px 28px -18px oklch(0.45 0.16 160 / 0.55), inset 0 1px 0 0 oklch(1 0 0 / 0.05)",
      }}
      className="flex w-[160px] shrink-0 snap-start flex-col items-center gap-2 rounded-2xl border border-border/80 bg-card p-3 text-center transition-[border-color,box-shadow] hover:border-emerald-glow/50"
    >
      <AvatarTier
        userId={m.user_id}
        avatarUrl={m.avatar_url}
        displayName={m.display_name ?? t("home.player")}
        tier={asDisplayTier(m.display_tier)}
        size={56}
      />
      <p className="line-clamp-1 text-[12px]">
        <TierName
          name={m.display_name ?? t("home.player")}
          tier={m.display_tier}
          fallbackColor="text-pearl"
          verified={m.is_verified}
          verifiedSize="xs"
        />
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
        {Math.round(m.score).toLocaleString(locale)} XP
      </p>
    </MotionLink>
  );
}

/**
 * Normalizes anything `getTopMovers` (or a misbehaving cache) could
 * return into a `TopMover[]`. The server contract is `TopMover[]`, but
 * we defend against `{ items|movers|data: [...] }` wrappers and log a
 * one-off warning if the payload shape is unexpected.
 */
function normalizeMovers(raw: unknown): TopMover[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw as TopMover[];
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    for (const key of ["items", "movers", "data", "result"]) {
      if (Array.isArray(obj[key])) return obj[key] as TopMover[];
    }
  }
  if (typeof console !== "undefined") {
    console.warn("[HomeTopMoversRail] Unexpected getTopMovers payload:", {
      type: typeof raw,
      value: raw,
    });
  }
  return [];
}

function MoversSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden px-5 pb-3" aria-hidden role="presentation">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="flex w-[160px] shrink-0 flex-col items-center gap-2 rounded-2xl border border-border bg-card p-3"
        >
          <div className="h-14 w-14 rounded-full bg-white/5" />
          <div className="h-3 w-24 rounded bg-white/5" />
          <div className="h-3 w-16 rounded bg-white/5" />
          <div className="h-3 w-12 rounded bg-white/5" />
        </div>
      ))}
    </div>
  );
}

function RailHeader() {
  const { t } = useI18n();
  return (
    <header className="mx-5 mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
          <TrendingUp className="h-3 w-3" /> {t("home.topMovers.label")}
        </p>
        <h2 className="mt-0.5 font-display text-[20px] font-bold leading-tight text-pearl">
          {t("home.topMovers.title")}
        </h2>
        <span aria-hidden className="mt-1.5 block h-px w-10 rounded-full bg-gradient-emerald" />
      </div>
      <Link
        to="/leaderboards"
        className="shrink-0 rounded-full border border-border bg-card px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:text-pearl"
      >
        {t("home.topMovers.allRanks")}
      </Link>
    </header>
  );
}

export function HomeTopMoversRail() {
  const { t } = useI18n();
  const { user } = useAuth();
  const fn = useServerFn(getTopMovers);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["home-top-movers", user?.id],
    queryFn: () => fn({}),
    enabled: !!user,
    staleTime: 60_000,
  });

  if (!user) return null;

  if (isLoading) {
    return (
      <section className="mt-8">
        <RailHeader />
        <MoversSkeleton />
      </section>
    );
  }

  const movers = normalizeMovers(data);
  const denied = isError && isPermissionError(error);

  if (isError || movers.length === 0) {
    return (
      <section className="mt-8">
        <RailHeader />
        {denied ? (
          <CarouselDeniedNotice error={error} label={t("home.topMovers.label")} />
        ) : (
          <p className="mx-5 rounded-2xl border border-border bg-card px-4 py-6 text-center text-[12px] text-mist">
            {t("home.topMovers.empty")}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="mt-8">
      <RailHeader />
      <ScrollableRail
        ariaLabel={t("home.topMovers.aria")}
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
