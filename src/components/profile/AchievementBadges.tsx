import * as React from "react";
import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Award,
  Crown,
  Flame,
  Lock,
  Moon,
  Shield,
  Target,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import type { AthleteAchievement } from "@/lib/athlete-stats.functions";
import { useI18n } from "@/lib/i18n";
import { hapticSelection } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { achievementArt } from "./achievement-art";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const TIER_RING: Record<AthleteAchievement["tier"], string> = {
  bronze: "border-amber-700/70",
  silver: "border-border",
  gold: "border-gold/75",
};

function getAchievementIcon(a: AthleteAchievement) {
  const key = `${a.id} ${a.title}`.toLowerCase();
  if (key.includes("fire") || key.includes("streak") || key.includes("flame")) return Flame;
  if (key.includes("night") || key.includes("moon")) return Moon;
  if (key.includes("brother") || key.includes("club") || key.includes("squad") || key.includes("host")) return Users;
  if (key.includes("mvp") || key.includes("crown") || key.includes("legend")) return Crown;
  if (key.includes("assassin") || key.includes("silent") || key.includes("target") || key.includes("sharp")) return Target;
  if (key.includes("iron") || key.includes("zap") || key.includes("fast")) return Zap;
  if (key.includes("shield") || key.includes("faith") || key.includes("punctual")) return Shield;
  if (key.includes("award")) return Award;
  return Trophy;
}

export function AchievementBadges({ items }: { items: AthleteAchievement[] }) {
  const { t } = useI18n();
  const [selected, setSelected] = React.useState<AthleteAchievement | null>(null);
  const [filter, setFilter] = React.useState<"all" | "unlocked" | "progress">("all");

  const unlockedCount = items.filter((a) => a.unlocked).length;
  const visibleItems = React.useMemo(() => {
    if (filter === "unlocked") return items.filter((a) => a.unlocked);
    if (filter === "progress") return items.filter((a) => !a.unlocked);
    return items;
  }, [items, filter]);

  return (
    <>
      <div
        data-testid="achievement-medallions-card"
        className="rounded-2xl border border-gold/30 bg-card/85 p-4 shadow-[var(--shadow-1)] backdrop-blur-md"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.24em] text-gold">
              {t("profile.section.achievements")}
            </p>
            <span className="rounded-full border border-border bg-secondary/70 px-2 py-0.5 font-mono text-[10px] font-bold text-pearl">
              {unlockedCount}/{items.length}
            </span>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-border bg-secondary/50 p-0.5">
            {(["all", "unlocked", "progress"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  hapticSelection();
                  setFilter(tab);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize transition",
                  filter === tab
                    ? "bg-card text-pearl shadow-sm"
                    : "text-mist hover:text-pearl",
                )}
              >
                {tab === "progress" ? "In progress" : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {visibleItems.map((a, i) => {
            const pct = achievementPercent(a);
            const Icon = getAchievementIcon(a);
            const art = achievementArt(a.id);
            const radius = 26;
            const circumference = 2 * Math.PI * radius;
            const dashOffset = circumference - (pct / 100) * circumference;

            return (
              <motion.button
                key={a.id}
                type="button"
                onClick={() => {
                  hapticSelection();
                  setSelected(a);
                }}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.03 * i, duration: 0.28 }}
                whileTap={{ scale: 0.96 }}
                className="group flex min-w-0 cursor-pointer flex-col items-center rounded-2xl border border-transparent p-1.5 text-center transition hover:border-border hover:bg-secondary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
                aria-label={`${a.title}. ${a.unlocked ? t("profile.achievement.earned") : t("profile.achievement.complete", { pct })}. ${t("profile.achievement.openDetails")}.`}
              >
                <div className="relative grid h-16 w-16 place-items-center">
                  {/* Radial progress ring */}
                  <svg
                    aria-hidden
                    className="pointer-events-none absolute inset-0 h-16 w-16 -rotate-90"
                    viewBox="0 0 60 60"
                  >
                    <circle
                      cx="30"
                      cy="30"
                      r={radius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      className="text-border"
                    />
                    {pct > 0 && (
                      <circle
                        cx="30"
                        cy="30"
                        r={radius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.75"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        className={a.unlocked ? "text-gold" : "text-emerald-core"}
                      />
                    )}
                  </svg>

                  {/* Sculpted medallion well */}
                  {art ? (
                    <img
                      src={art}
                      alt=""
                      aria-hidden
                      draggable={false}
                      className={cn(
                        "relative h-11 w-11 transition-transform group-hover:scale-105",
                        !a.unlocked && "opacity-45 grayscale",
                      )}
                    />
                  ) : (
                  <div
                    className={cn(
                      "relative grid h-12 w-12 place-items-center rounded-full border transition-transform group-hover:scale-105",
                      a.unlocked
                        ? `${TIER_RING[a.tier]} bg-gold/15 text-gold shadow-sm`
                        : "border-border bg-secondary/75 text-pearl/80",
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden />
                  </div>
                  )}

                  {/* Subtle corner lock pip or fraction pill */}
                  {!a.unlocked && a.progress ? (
                    <span className="absolute -bottom-1 rounded-full border border-border bg-card px-1.5 py-0.2 font-mono text-[9px] font-bold text-emerald-glow shadow-xs">
                      {a.progress.have}/{a.progress.need}
                    </span>
                  ) : !a.unlocked ? (
                    <span
                      aria-hidden
                      className="absolute bottom-0 right-0 grid h-5 w-5 place-items-center rounded-full border border-border bg-card text-mist shadow-xs"
                    >
                      <Lock className="h-2.5 w-2.5" />
                    </span>
                  ) : null}
                </div>

                <span
                  className={cn(
                    "mt-2 line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.06em]",
                    a.unlocked ? "text-pearl" : "text-mist",
                  )}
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
  const Icon = achievement ? getAchievementIcon(achievement) : Trophy;
  const detailArt = achievement ? achievementArt(achievement.id) : undefined;

  return (
    <Sheet open={!!achievement} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[82dvh] overflow-y-auto rounded-t-3xl border-gold/30 bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-6"
      >
        {achievement && (
          <div className="mx-auto w-full max-w-md">
            <SheetHeader className="pr-8 text-left">
              <div className="flex items-center gap-3">
                {detailArt ? (
                  <img
                    src={detailArt}
                    alt=""
                    aria-hidden
                    draggable={false}
                    className={cn("h-16 w-16 shrink-0", !achievement.unlocked && "opacity-45 grayscale")}
                  />
                ) : (
                <div
                  className={cn(
                    "grid h-14 w-14 shrink-0 place-items-center rounded-2xl border-2",
                    achievement.unlocked
                      ? "border-gold/60 bg-gold/15 text-gold"
                      : "border-border bg-secondary/75 text-pearl",
                  )}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                    {t("profile.achievement.tier", { tier: achievement.tier })}
                  </p>
                  <SheetTitle className="font-display text-2xl font-black text-pearl">
                    {achievement.title}
                  </SheetTitle>
                </div>
              </div>
              <SheetDescription className="mt-3 text-sm leading-relaxed text-mist">
                {achievement.desc}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-5 rounded-2xl border border-border bg-card p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
                How to earn this
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-pearl">
                  {achievement.unlocked
                    ? t("profile.achievement.earned")
                    : t("profile.achievement.currentProgress")}
                </span>
                <span className="font-mono text-xs font-bold text-emerald-glow">{pct}%</span>
              </div>
              <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow transition-[width] duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              {achievement.progress && (
                <p className="mt-2 text-xs text-mist">
                  {t("profile.achievement.completed", {
                    have: achievement.progress.have,
                    need: achievement.progress.need,
                  })}
                </p>
              )}
            </div>

            <Link
              to="/rewards/achievements"
              className="mt-4 flex min-h-12 w-full items-center justify-between rounded-2xl border border-emerald-glow/40 bg-emerald-core/15 px-4 text-sm font-bold text-pearl transition hover:bg-emerald-core/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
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
