import * as React from "react";
import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Lock, Trophy } from "lucide-react";
import type { AthleteAchievement } from "@/lib/athlete-stats.functions";
import { useI18n } from "@/lib/i18n";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const TIER_RING: Record<AthleteAchievement["tier"], string> = {
  bronze: "border-amber-700/60",
  silver: "border-mist/60",
  gold: "border-gold/70",
};

export function AchievementBadges({ items }: { items: AthleteAchievement[] }) {
  const { t } = useI18n();
  const [selected, setSelected] = React.useState<AthleteAchievement | null>(null);

  return (
    <>
      <div className="rounded-2xl border border-gold/25 bg-background/40 p-4 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-gold">
            {t("profile.section.achievements")}
          </p>
          <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-mist/70">
            {t("profile.section.tapForDetails")}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-3">
          {items.map((a, i) => {
            const pct = achievementPercent(a);
            return (
              <motion.button
                key={a.id}
                type="button"
                onClick={() => setSelected(a)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, duration: 0.35 }}
                whileTap={{ scale: 0.96 }}
                className="flex min-w-0 flex-col items-center rounded-xl text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                aria-label={`${a.title}. ${a.unlocked ? t("profile.achievement.earned") : t("profile.achievement.complete", { pct })}. ${t("profile.achievement.openDetails")}.`}
              >
                <div
                  className={`relative grid h-14 w-14 place-items-center rounded-full border-2 ${TIER_RING[a.tier]}`}
                  style={{
                    background: a.unlocked
                      ? "linear-gradient(135deg, oklch(0.78 0.17 156 / 0.25), oklch(0.78 0.12 82 / 0.25))"
                      : "oklch(0.16 0.005 160 / 0.6)",
                    boxShadow: a.unlocked ? "0 0 16px oklch(0.78 0.17 156 / 0.45)" : undefined,
                  }}
                >
                  {a.unlocked ? (
                    <Trophy className="h-5 w-5 text-gold" aria-hidden />
                  ) : (
                    <Lock className="h-4 w-4 text-mist" aria-hidden />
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
                <span
                  className={`mt-2 line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                    a.unlocked ? "text-pearl" : "text-mist"
                  }`}
                >
                  {a.title}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      <AchievementDetailSheet
        achievement={selected}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </>
  );
}

function achievementPercent(achievement: AthleteAchievement): number {
  if (achievement.unlocked) return 100;
  if (!achievement.progress || achievement.progress.need <= 0) return 0;
  return Math.min(100, Math.round((achievement.progress.have / achievement.progress.need) * 100));
}

function AchievementDetailSheet({
  achievement,
  onOpenChange,
}: {
  achievement: AthleteAchievement | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const pct = achievement ? achievementPercent(achievement) : 0;

  return (
    <Sheet open={!!achievement} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[82dvh] overflow-y-auto rounded-t-2xl border-gold/25 bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-6"
      >
        {achievement && (
          <div className="mx-auto w-full max-w-md">
            <SheetHeader className="pr-8 text-left">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-gold">
                {t("profile.achievement.tier", { tier: achievement.tier })}
              </p>
              <SheetTitle className="font-display text-2xl font-black text-pearl">
                {achievement.title}
              </SheetTitle>
              <SheetDescription className="text-sm leading-relaxed text-mist">
                {achievement.desc}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-6 rounded-xl border border-border bg-card/55 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-pearl">
                  {achievement.unlocked ? t("profile.achievement.earned") : t("profile.achievement.currentProgress")}
                </span>
                <span className="text-xs font-bold text-emerald-glow">{pct}%</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow transition-[width] duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {achievement.progress && (
                <p className="mt-2 text-[11px] text-mist">
                  {t("profile.achievement.completed", { have: achievement.progress.have, need: achievement.progress.need })}
                </p>
              )}
            </div>

            <Link
              to="/rewards/achievements"
              className="mt-5 flex min-h-12 w-full items-center justify-between rounded-xl border border-emerald-glow/30 bg-emerald-core/12 px-4 text-sm font-bold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              <span>{t("profile.achievement.openHistory")}</span>
              <ArrowRight className="h-4 w-4 text-emerald-glow" aria-hidden />
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
