/**
 * Luxury holographic Player Card — FIFA Ultimate Team / NBA 2K inspired,
 * ILWIR emerald + gold identity. Plug into Profile after the hero card.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
import { Calendar, MapPin, Zap, Trophy, Shield, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getPlayerInsights } from "@/lib/player-insights.functions";
import { cn } from "@/lib/utils";

const ICONS = { calendar: Calendar, map: MapPin, bolt: Zap, trophy: Trophy, shield: Shield } as const;

type Props = {
  name: string;
  avatarUrl?: string | null;
  initial: string;
  level: number;
  sport?: string | null;
  position?: string | null;
  attendancePct?: number;
  energy?: string | null;
};

export function PlayerCard({
  name,
  avatarUrl,
  initial,
  level,
  sport,
  position,
  attendancePct = 0,
  energy,
}: Props) {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const fn = useServerFn(getPlayerInsights);
  const { data } = useQuery({
    queryKey: ["player-insights", user?.id],
    enabled: !!user,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: () => fn({}),
  });

  // Radar-style mini stats — derived from attendance/level/energy for v1.
  const stats = useMemo(() => {
    const e = energy === "competitive" ? 90 : energy === "casual" ? 55 : 75;
    return [
      { label: "ATT", value: Math.min(99, Math.round(attendancePct)) || 60 },
      { label: "PAC", value: Math.min(99, 50 + level * 4) },
      { label: "STA", value: Math.min(99, 55 + level * 3) },
      { label: "DIS", value: Math.min(99, 60 + Math.round(level * 2.5)) },
      { label: "ENG", value: e },
      { label: "IMN", value: Math.min(99, 70 + level) },
    ];
  }, [attendancePct, level, energy]);

  return (
    <section className="px-5 pt-5">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[28px] border border-gold/30 p-[1.5px]"
        style={{
          background:
            "conic-gradient(from 140deg at 50% 50%, oklch(0.78 0.13 80 / 0.9), oklch(0.55 0.14 160 / 0.9), oklch(0.78 0.13 80 / 0.9))",
        }}
      >
        <div
          className="relative overflow-hidden rounded-[26px] p-5"
          style={{
            background:
              "linear-gradient(160deg, oklch(0.13 0.02 160) 0%, oklch(0.09 0.01 160) 55%, oklch(0.11 0.04 80 / 0.92) 100%)",
          }}
        >
          {/* holographic sweep */}
          {!reduced && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(115deg, transparent 30%, oklch(1 0 0 / 0.08) 50%, transparent 70%)",
              }}
              animate={{ x: ["-40%", "60%"] }}
              transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut", repeatDelay: 1.6 }}
            />
          )}
          {/* corner glows */}
          <span
            aria-hidden
            className="pointer-events-none absolute -left-12 -top-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.68 0.16 158 / 0.35)" }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute -right-12 -bottom-12 h-40 w-40 rounded-full blur-3xl"
            style={{ background: "oklch(0.78 0.13 80 / 0.3)" }}
          />

          {/* header row */}
          <div className="relative flex items-start gap-4">
            <div
              className="relative h-20 w-16 shrink-0 overflow-hidden rounded-2xl border border-gold/50"
              style={{
                background:
                  "linear-gradient(160deg, oklch(0.2 0.02 160), oklch(0.12 0.01 160))",
              }}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center font-display text-3xl font-black text-pearl">
                  {initial}
                </div>
              )}
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-onyx/85 to-transparent px-1 py-1 text-center font-display text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
                LV {level}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
                <Sparkles className="mr-1 inline h-3 w-3" />
                Player Card
              </p>
              <h3 className="mt-1 truncate font-display text-xl font-black leading-tight text-pearl">
                {name}
              </h3>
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

          {/* radar stat grid */}
          <div className="relative mt-5 grid grid-cols-3 gap-2">
            {stats.map((s) => (
              <div
                key={s.label}
                className="relative overflow-hidden rounded-xl border border-border/60 bg-background/40 px-3 py-2 backdrop-blur-md"
              >
                <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-mist">{s.label}</p>
                <p
                  className={cn(
                    "font-display text-lg font-black leading-none",
                    s.value >= 85 ? "text-gold" : s.value >= 70 ? "text-emerald-glow" : "text-pearl",
                  )}
                  style={
                    s.value >= 85
                      ? { textShadow: "0 0 12px oklch(0.78 0.13 80 / 0.65)" }
                      : undefined
                  }
                >
                  {s.value}
                </p>
                <span
                  className="mt-1 block h-1 overflow-hidden rounded-full bg-muted/60"
                  aria-hidden
                >
                  <motion.span
                    className="block h-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${s.value}%` }}
                    transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      background:
                        s.value >= 85
                          ? "linear-gradient(90deg, var(--emerald-glow), var(--gold))"
                          : "linear-gradient(90deg, var(--emerald-core), var(--emerald-glow))",
                    }}
                  />
                </span>
              </div>
            ))}
          </div>

          {/* insights */}
          {(data?.insights?.length ?? 0) > 0 && (
            <div className="relative mt-5 space-y-2">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
                AI Insights
              </p>
              {data!.insights.map((it, i) => {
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
