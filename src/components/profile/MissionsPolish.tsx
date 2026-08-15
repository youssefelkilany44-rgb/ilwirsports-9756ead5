/**
 * Weekly Mission polish — presentation only.
 *
 * Pieces:
 *  - <MilestoneCelebration/>  One-shot confetti + haptic when the weekly
 *    milestone unlocks. Reduced-motion gated.
 *  - <MilestoneShareButton/>  Share via Web Share API (text fallback).
 *  - <NextWeekPreview/>       Static preview card for next week's plan.
 *  - <MembersOnlyMissionsSlot/> Tries to load src/lib/membership-perks.ts
 *    at runtime; renders nothing when the module is absent (default state).
 *
 * Engine, mission targets, and XP amounts are untouched.
 */
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Share2, CalendarClock, Crown } from "lucide-react";
import { milestoneHaptic } from "@/lib/haptics";
import { toast } from "sonner";
import { APP_ORIGIN } from "@/lib/routes";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";

export function MilestoneCelebration({ active, reduced }: { active: boolean; reduced: boolean }) {
  const fired = useRef(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!active || fired.current) return;
    fired.current = true;
    milestoneHaptic();
    if (reduced) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 1600);
    return () => clearTimeout(t);
  }, [active, reduced]);

  if (!show) return null;
  const colors = ["#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#a78bfa"];
  const dots = Array.from({ length: 26 });
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {dots.map((_, i) => {
        const angle = (Math.PI * 2 * i) / dots.length;
        const dist = 80 + Math.random() * 120;
        const color = colors[i % colors.length];
        return (
          <motion.span
            key={i}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(angle) * dist,
              y: Math.sin(angle) * dist - 40,
              opacity: 0,
              scale: 0.6,
            }}
            transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-1/2 top-1/2 block h-1.5 w-1.5 rounded-full"
            style={{ background: color }}
          />
        );
      })}
    </div>
  );
}

export function MilestoneShareButton({ xp = 150 }: { xp?: number }) {
  const { t } = useI18n();
  const onShare = async () => {
    const text = `Weekly Milestone complete on ILWIR · +${xp} XP. Built through workrate. 🟢🟡`;
    const url = APP_ORIGIN;
    try {
      if (typeof navigator !== "undefined" && (navigator as any).share) {
        await (navigator as any).share({ title: "ILWIR Weekly Milestone", text, url });
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast.success(t("profile.status.copied"));
      }
    } catch {
      /* user cancelled — silent */
    }
  };
  return (
    <button
      type="button"
      onClick={onShare}
      className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold hover:bg-gold/20"
      aria-label={t("profile.milestone.share")}
    >
      <Share2 className="h-3 w-3" /> {t("profile.action.share")}
    </button>
  );
}

export function NextWeekPreview({ countdown }: { countdown: string | null }) {
  const { t } = useI18n();
  if (!countdown) return null;
  return (
    <section className="mx-5 mt-3">
      <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card/50 p-3">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/15 text-emerald-glow">
          <CalendarClock className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[12px] font-bold text-pearl">{t("profile.milestone.nextWeek")}</p>
          <p className="text-[11px] text-mist">
            {t("profile.milestone.aiSurge", { countdown })}{" "}
            <span className="text-emerald-glow font-semibold">{countdown}</span>.
          </p>
        </div>
        <DiamondIcon className="h-4 w-4 text-emerald-glow/70" />
      </div>
    </section>
  );
}

/**
 * Members-only slot — hidden by default. If src/lib/membership-perks.ts
 * ever exists and exports a `membersMissionsSlot` helper, render it here.
 */
export function MembersOnlyMissionsSlot({ userId }: { userId?: string | null }) {
  const { t } = useI18n();
  const [node, setNode] = useState<React.ReactNode>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const modPath = "@/lib/membership-perks";
        const mod: any = await import(/* @vite-ignore */ modPath).catch(() => null);
        if (!mod || cancelled) return;
        const slot = mod.membersMissionsSlot ?? mod.default;
        if (typeof slot === "function") {
          const result = await slot({ userId });
          if (!cancelled) setNode(result ?? null);
        }
      } catch {
        /* file absent — stay hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!node) return null;
  return (
    <section className="mx-5 mt-3">
      <div className="rounded-2xl border border-gold/30 bg-gradient-onyx p-3">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
          <Crown className="h-3 w-3" /> {t("profile.members.members")}
        </div>
        {node}
      </div>
    </section>
  );
}
