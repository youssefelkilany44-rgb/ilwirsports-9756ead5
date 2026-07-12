/**
 * QuickSheetRadarMini — compact athlete radar for the PlayerQuickSheet.
 *
 * Lazy-loads getAthleteStats only when sheet opens, so the sheet's first
 * paint is unaffected. Tapping any stat opens an inline explainer directly
 * under the radar so no modal/portal layer can stack above the QuickSheet.
 *
 * Owner-only by default — radar is a personal reputation surface; if the
 * server fn 401s for other users the component just shows the static
 * placeholder, no UI thrash.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAthleteStats, type StatBlock } from "@/lib/athlete-stats.functions";
import { AthleteRadar } from "@/components/profile/AthleteRadar";
import { InlineStatExplainer } from "@/components/profile/InlineStatExplainer";
import { statTone } from "@/lib/stat-meta";
import { cn } from "@/lib/utils";
import { Flame, TrendingUp } from "lucide-react";

type Props = {
  userId: string;
  isSelf: boolean;
};

export function QuickSheetRadarMini({ userId, isSelf }: Props) {
  const fetchStats = useServerFn(getAthleteStats);
  const [active, setActive] = useState<StatBlock | null>(null);

  // For now stats only fetch for self (athlete-stats requires viewer == user).
  const enabled = isSelf;
  const { data, isLoading } = useQuery({
    queryKey: ["athlete-stats", userId],
    queryFn: () => fetchStats({}),
    enabled,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // For non-self viewers, render a privacy-safe placeholder showing the 6
  // stat keys — keeps the radar slot present on every preview while
  // respecting `xp_events` owner-only RLS.
  if (!enabled) {
    const KEYS: Array<"ATT" | "PAC" | "STA" | "ENG" | "DIS" | "IMM"> = [
      "ATT",
      "PAC",
      "STA",
      "ENG",
      "DIS",
      "IMM",
    ];
    return (
      <div className="mt-4 rounded-2xl border border-gold/20 bg-background/40 px-3 py-3 backdrop-blur-md">
        <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Reputation
        </p>
        <div className="mt-2 grid grid-cols-6 gap-1.5">
          {KEYS.map((k) => (
            <div
              key={k}
              className="rounded-lg border border-border bg-card/40 px-1 py-1.5 text-center"
            >
              <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-mist">{k}</p>
              <p className="mt-0.5 font-display text-sm font-black leading-none text-pearl/60">
                ··
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-[10px] text-mist">
          Private — only visible to this player.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-gold/20 bg-background/40 px-3 py-3 backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between">
        <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          Reputation
        </p>
        {data && (
          <p className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
            <Flame className="h-3 w-3" />
            {data.streak.current}d streak
          </p>
        )}
      </div>
      {isLoading || !data ? (
        <div className="grid place-items-center py-4">
          <div className="h-32 w-32 animate-pulse rounded-full bg-white/5" />
        </div>
      ) : (
        <>
          <div className="relative grid place-items-center">
            <AthleteRadar stats={data.stats} size={200} />
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              {(() => {
                const ovr = data.ovr;
                const tier = data.tier;
                const toneText =
                  tier.tone === "gold"
                    ? "text-gold"
                    : tier.tone === "emerald"
                      ? "text-emerald-glow"
                      : "text-mist";
                return (
                  <div className="flex flex-col items-center">
                    <p className="font-mono text-[9px] uppercase tracking-[0.28em] text-mist">
                      OVR
                    </p>
                    <p
                      className="font-display text-[40px] font-black leading-none text-gold"
                      style={{ textShadow: "0 0 20px oklch(0.78 0.17 156 / 0.55)" }}
                    >
                      {ovr}
                    </p>
                    <span
                      className={cn(
                        "mt-0.5 font-display text-[9px] font-bold uppercase tracking-[0.22em]",
                        toneText,
                      )}
                    >
                      {tier.label}
                    </span>
                  </div>
                );
              })()}
            </div>
          </div>
          {/* Tap pills under radar */}
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {data.stats.map((s) => {
              const tone = statTone(s.value);
              const toneText =
                tone === "gold"
                  ? "text-gold"
                  : tone === "emerald"
                    ? "text-emerald-glow"
                    : "text-pearl";
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setActive((prev) => (prev?.key === s.key ? null : s))}
                  aria-expanded={active?.key === s.key}
                  aria-controls="quick-sheet-inline-stat-explainer"
                  className={cn(
                    "rounded-lg border border-border bg-card/40 px-2 py-1.5 text-center transition active:scale-[0.97]",
                    active?.key === s.key && "border-gold/70 bg-gold/[0.08]",
                  )}
                >
                  <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-mist">
                    {s.key}
                  </p>
                  <p className={cn("font-display text-base font-black leading-none", toneText)}>
                    {s.value}
                  </p>
                </button>
              );
            })}
          </div>
          <div className="mt-2">
            {active ? (
              <InlineStatExplainer
                id="quick-sheet-inline-stat-explainer"
                stat={active}
                onCollapse={() => setActive(null)}
              />
            ) : (
              <p
                id="quick-sheet-inline-stat-explainer"
                className="flex items-center justify-center gap-1 text-[10px] text-mist"
              >
                <TrendingUp className="h-3 w-3" />
                Tap a stat to see how it grows
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
