/**
 * Luxury ILWIR Sports Player Card — obsidian + gold frame, neon-green glow,
 * holographic shine sweep, real stats with tap-to-explain tiles.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { Calendar, MapPin, Zap, Trophy, Shield, Sparkles, BadgeCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getPlayerInsights } from "@/lib/player-insights.functions";
import { getAthleteStats } from "@/lib/athlete-stats.functions";
import { useMembership } from "@/hooks/use-membership";
import { hasPerk, requiredTierFor, type MembershipTier } from "@/lib/membership-perks";
import { cn } from "@/lib/utils";


const ICONS = { calendar: Calendar, map: MapPin, bolt: Zap, trophy: Trophy, shield: Shield } as const;

type Props = {
  name: string;
  avatarUrl?: string | null;
  initial: string;
  level: number;
  sport?: string | null;
  position?: string | null;
  energy?: string | null;
  verified?: boolean;
  displayTier?: "free" | "plus" | "pro" | "elite";
};

const TIER_RING: Record<string, string> = {
  bronze: "from-amber-700 via-amber-500 to-amber-700",
  silver: "from-zinc-300 via-zinc-100 to-zinc-300",
  gold: "from-yellow-700 via-yellow-300 to-yellow-700",
  obsidian: "from-zinc-700 via-emerald-400 to-yellow-400",
};

export function PlayerCard({
  name,
  avatarUrl,
  initial,
  level,
  sport,
  position,
  energy,
  verified = false,
  displayTier = "free",
}: Props) {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const membership = useMembership();
  const insightsFn = useServerFn(getPlayerInsights);
  const statsFn = useServerFn(getAthleteStats);

  const insightsQ = useQuery({
    queryKey: ["player-insights", user?.id],
    enabled: !!user,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: () => insightsFn({}),
  });

  const statsQ = useQuery({
    queryKey: ["athlete-stats", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: () => statsFn({}),
  });

  const data = insightsQ.data;
  const s = statsQ.data;
  const stats = s?.stats ?? [];
  const rank = s?.rank ?? { title: "Rising Rookie", tier: "bronze" as const };
  const live = (s?.liveStatus ?? "idle") as "live" | "upcoming" | "idle";
  const effectiveTier = (membership.tier ?? displayTier) as MembershipTier;
  const canSeeAdvancedInsights = hasPerk(effectiveTier, "ai.advancedInsights");
  const aiRequiredTier = requiredTierFor("ai.advancedInsights");

  const liveDot =
    live === "live"
      ? { color: "var(--emerald-glow)", label: "LIVE" }
      : live === "upcoming"
        ? { color: "var(--gold)", label: "TODAY" }
        : null;


  return (
    <section className="px-5 pt-5">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] p-[2px]"
        style={{
          background:
            "conic-gradient(from 140deg at 50% 50%, oklch(0.86 0.08 84 / 0.95), oklch(0.55 0.14 160 / 0.9), oklch(0.78 0.13 80 / 0.95), oklch(0.78 0.17 156 / 0.85), oklch(0.86 0.08 84 / 0.95))",
          boxShadow:
            "0 0 0 1px oklch(0.86 0.08 84 / 0.3), 0 30px 70px -25px oklch(0.78 0.17 156 / 0.45)",
        }}
      >
        {/* floating outer glow */}
        {!reduced && (
          <motion.span
            aria-hidden
            className="pointer-events-none absolute -inset-4 rounded-[34px] blur-2xl"
            style={{ background: "oklch(0.78 0.17 156 / 0.18)" }}
            animate={{ opacity: [0.4, 0.7, 0.4] }}
            transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
          />
        )}

        <div
          className="relative overflow-hidden rounded-[26px] p-5"
          style={{
            background:
              "linear-gradient(160deg, oklch(0.13 0.02 160) 0%, oklch(0.07 0.005 160) 55%, oklch(0.11 0.04 80 / 0.95) 100%)",
          }}
        >
          {/* holographic sweep */}
          {!reduced && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(115deg, transparent 30%, oklch(1 0 0 / 0.12) 50%, transparent 70%)",
              }}
              animate={{ x: ["-40%", "60%"] }}
              transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut", repeatDelay: 1.4 }}
            />
          )}
          {/* corner glows */}
          <span
            aria-hidden
            className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.68 0.16 158 / 0.4)" }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -right-12 -bottom-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.78 0.13 80 / 0.35)" }}
          />

          {/* header row */}
          <div className="relative flex items-start gap-4">
            <div className="relative shrink-0">
              {displayTier === "elite" && (
                <span
                  aria-label="Elite member"
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-4 z-10 leading-none select-none"
                  style={{
                    fontSize: 22,
                    filter:
                      "drop-shadow(0 2px 3px rgba(0,0,0,0.6)) drop-shadow(0 0 8px rgba(255,210,90,0.8))",
                  }}
                >
                  👑
                </span>
              )}
              <div
                className={cn(
                  "relative h-20 w-16 overflow-hidden rounded-2xl p-[1.5px]",
                  "bg-gradient-to-br",
                  TIER_RING[rank.tier],
                )}
              >
                <div
                  className="relative h-full w-full overflow-hidden rounded-[14px]"
                  style={{
                    background:
                      "linear-gradient(160deg, oklch(0.2 0.02 160), oklch(0.1 0.01 160))",
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="h-full w-full object-cover" style={{ objectPosition: "50% 25%" }} />
                  ) : (
                    <div className="grid h-full w-full place-items-center font-display text-3xl font-black text-pearl">
                      {initial}
                    </div>
                  )}
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-onyx/90 to-transparent px-1 py-1 text-center font-display text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
                    LV {level}
                  </span>
                </div>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
                  <Sparkles className="mr-1 inline h-3 w-3" />
                  Player Card
                </p>
                {liveDot && (
                  <span
                    className="ml-auto flex items-center gap-1.5 rounded-full border border-border/50 bg-background/50 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.22em]"
                    style={{ color: liveDot.color }}
                  >
                    <motion.span
                      className="block h-1.5 w-1.5 rounded-full"
                      style={{ background: liveDot.color, boxShadow: `0 0 8px ${liveDot.color}` }}
                      animate={{ opacity: [1, 0.4, 1] }}
                      transition={{ duration: 1.4, repeat: Infinity }}
                    />
                    {liveDot.label}
                  </span>
                )}
              </div>

              <h3 className="mt-1 flex items-center gap-1.5 truncate font-display text-xl font-black leading-tight text-pearl">
                <span className="truncate">{name}</span>
                {verified && (
                  <BadgeCheck
                    className="h-4 w-4 shrink-0 text-emerald-glow"
                    style={{ filter: "drop-shadow(0 0 6px oklch(0.78 0.17 156 / 0.8))" }}
                  />
                )}
              </h3>
              <div className="mt-0.5 flex items-center gap-2 text-[10px]">
                <span className="font-mono uppercase tracking-[0.2em] text-mist">
                  ID · ILW-{s?.ilwirId ?? "•••••"}
                </span>
                <span className="text-gold/60">·</span>
                <span
                  className="font-display font-bold uppercase tracking-[0.18em] text-gold"
                  style={{ textShadow: "0 0 12px oklch(0.86 0.08 84 / 0.4)" }}
                >
                  {rank.title}
                </span>
              </div>
              <p
                className="mt-1 line-clamp-1 font-display text-sm font-bold text-emerald-glow"
                style={{ textShadow: "0 0 18px oklch(0.78 0.16 160 / 0.55)" }}
              >
                {data?.archetype ?? "Identity forming…"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {sport && (
                  <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow">
                    {sport}
                  </span>
                )}
                {position && (
                  <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">
                    {position}
                  </span>
                )}
                {energy && (
                  <span className="rounded-full border border-border bg-card/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                    {energy}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* triple stat strip */}
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {[
              { k: "Streak", v: `${s?.streak.current ?? 0}d`, sub: `Best ${s?.streak.best ?? 0}` },
              { k: "Wins", v: `${s?.wins ?? 0}`, sub: "MVPs" },
              { k: "Consistency", v: `${s?.consistency ?? 0}%`, sub: "60d" },
            ].map((t) => (
              <div
                key={t.k}
                className="rounded-xl border border-gold/20 bg-background/40 px-2.5 py-2 text-center backdrop-blur-md"
              >
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{t.k}</p>
                <p
                  className="font-display text-base font-black leading-tight text-pearl"
                  style={{ textShadow: "0 0 10px oklch(0.78 0.17 156 / 0.35)" }}
                >
                  {t.v}
                </p>
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-gold/70">{t.sub}</p>
              </div>
            ))}
          </div>

          {/* stat grid */}
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            {stats.map((stat) => (
              <div
                key={stat.key}
                className="relative overflow-hidden rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-left backdrop-blur-md"
              >
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">
                    {stat.key}
                  </p>
                </div>
                <p
                  className={cn(
                    "font-display text-lg font-black leading-none",
                    stat.value >= 85 ? "text-gold" : stat.value >= 70 ? "text-emerald-glow" : "text-pearl",
                  )}
                  style={
                    stat.value >= 85
                      ? { textShadow: "0 0 12px oklch(0.78 0.13 80 / 0.65)" }
                      : undefined
                  }
                >
                  {stat.value}
                </p>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted/60" aria-hidden>
                  <motion.span
                    className="block h-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${stat.value}%` }}
                    transition={{ type: "spring", stiffness: 180, damping: 22 }}
                    style={{
                      background:
                        stat.value >= 85
                          ? "linear-gradient(90deg, var(--emerald-glow), var(--gold))"
                          : "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow))",
                    }}
                  />
                </span>
              </div>
            ))}
          </div>

          {/* AI insights */}
          {canSeeAdvancedInsights && (data?.insights?.length ?? 0) > 0 && (
            <div className="relative mt-5 space-y-2">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
                AI Insights
              </p>
              {(data?.insights ?? []).map((it, i) => {
                const Icon = ICONS[it.icon] ?? Zap;
                return (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + i * 0.08, duration: 0.4 }}
                    className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-background/30 px-3 py-2 backdrop-blur-md"
                  >
                    <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-gradient-emerald shadow-emerald-soft">
                      <Icon className="h-3.5 w-3.5 text-onyx" />
                    </span>
                    <p className="text-[12px] leading-snug text-pearl/90">{it.text}</p>
                  </motion.div>
                );
              })}
            </div>
          )}

          {!canSeeAdvancedInsights && (
            <div className="relative mt-5 rounded-2xl border border-gold/30 bg-gold/[0.06] px-3 py-3 text-center">
              <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
                🔒 AI Insights — unlock with {aiRequiredTier}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-mist">
                Pro coaching reveals the next move to raise your OVR fastest.
              </p>
              <Link
                to={"/membership" as never}
                className="mt-3 inline-flex rounded-full bg-gold px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-onyx hover:bg-gold/90"
              >
                Unlock with {aiRequiredTier}
              </Link>
            </div>
          )}

          {data?.tagline && (
            <p className="relative mt-4 border-t border-border/40 pt-3 text-center font-display text-[11px] italic text-mist">
              “{data.tagline}”
            </p>
          )}
        </div>
      </motion.div>

    </section>
  );
}
