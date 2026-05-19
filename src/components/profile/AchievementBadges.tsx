import { motion } from "framer-motion";
import { Trophy, Lock } from "lucide-react";
import type { AthleteAchievement } from "@/lib/athlete-stats.functions";

const TIER_RING: Record<AthleteAchievement["tier"], string> = {
  bronze: "border-amber-700/60",
  silver: "border-mist/60",
  gold: "border-gold/70",
};

export function AchievementBadges({ items }: { items: AthleteAchievement[] }) {
  return (
    <div className="rounded-2xl border border-gold/25 bg-background/40 p-4 backdrop-blur-md">
      <p className="mb-3 font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
        Achievements
      </p>
      <div className="grid grid-cols-4 gap-3">
        {items.map((a, i) => {
          const pct = a.progress ? Math.min(100, Math.round((a.progress.have / a.progress.need) * 100)) : 0;
          return (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 * i, duration: 0.35 }}
              className="flex flex-col items-center text-center"
              title={`${a.title} — ${a.desc}`}
            >
              <div
                className={`relative grid h-14 w-14 place-items-center rounded-full border-2 ${TIER_RING[a.tier]}`}
                style={{
                  background: a.unlocked
                    ? "linear-gradient(135deg, oklch(0.78 0.17 156 / 0.25), oklch(0.78 0.12 82 / 0.25))"
                    : "oklch(0.16 0.005 160 / 0.6)",
                  boxShadow: a.unlocked
                    ? "0 0 16px oklch(0.78 0.17 156 / 0.45)"
                    : undefined,
                }}
              >
                {a.unlocked ? (
                  <Trophy className="h-5 w-5 text-gold" />
                ) : (
                  <Lock className="h-4 w-4 text-mist" />
                )}
                {!a.unlocked && a.progress && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 -bottom-1 h-1 overflow-hidden rounded-full bg-muted/40"
                  >
                    <span
                      className="block h-full bg-gradient-to-r from-emerald-core to-emerald-glow"
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                )}
              </div>
              <p
                className={`mt-2 line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                  a.unlocked ? "text-pearl" : "text-mist"
                }`}
              >
                {a.title}
              </p>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
