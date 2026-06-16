/**
 * PlaybookCelebrationBridge — global, one-shot cue layer for membership plays.
 * Any route/component that marks the shared playbook store gets the same toast,
 * haptic, and tiny visual burst without changing XP/RLS/perk logic.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { PLAYBOOK, usePlaybookStore, type PlayId } from "@/lib/playbook-store";

const TOAST_LABELS: Record<PlayId, string> = {
  "card.reveal": "Player card revealed ✓",
  "card.share": "Card shared ✓",
  "store.early": "Early drops unlocked ✓",
  "store.discount": "Member pricing unlocked ✓",
  "session.boost": "XP Boost unlocked ✓",
  "vip.use": "XP Boost unlocked ✓",
};

export function PlaybookCelebrationBridge() {
  const tier = usePlaybookStore((s) => s.tier);
  const lastMarked = usePlaybookStore((s) => s.lastMarked);
  const { reduced } = useMotionPreference();
  const fired = useRef<Record<string, true>>({});
  const [burst, setBurst] = useState<{ id: PlayId; key: string } | null>(null);

  const activePlayIds = useMemo(
    () => new Set(tier ? PLAYBOOK[tier].map((p) => p.id) : []),
    [tier],
  );

  useEffect(() => {
    if (!lastMarked) return;
    if (!activePlayIds.has(lastMarked.id)) return;
    const key = `${lastMarked.id}:${lastMarked.at}`;
    if (fired.current[key]) return;
    fired.current[key] = true;

    toast.success(TOAST_LABELS[lastMarked.id], { duration: 1800 });
    try { haptic(14); } catch {}
    if (!reduced) setBurst({ id: lastMarked.id, key });
  }, [activePlayIds, lastMarked, reduced]);

  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(null), 900);
    return () => clearTimeout(t);
  }, [burst]);

  return (
    <AnimatePresence>
      {burst ? (
        <motion.div
          key={burst.key}
          aria-hidden
          className="pointer-events-none fixed left-1/2 top-[18dvh] z-[140] -translate-x-1/2"
          initial={{ opacity: 0, y: 16, scale: 0.82 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16, scale: 0.92 }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
        >
          <div className="relative grid h-14 w-14 place-items-center rounded-full border border-emerald-300/40 bg-emerald-400/20 text-emerald-200 shadow-[0_0_34px_rgba(52,211,153,0.35)] backdrop-blur-md">
            <CheckCircle2 className="h-8 w-8" />
            <ConfettiBurst />
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function ConfettiBurst() {
  return (
    <span className="absolute inset-0">
      {Array.from({ length: 10 }).map((_, i) => {
        const angle = (i / 10) * Math.PI * 2;
        const dx = Math.cos(angle) * 38;
        const dy = Math.sin(angle) * 38;
        const colors = ["#FACC15", "#10B981", "#F472B6", "#60A5FA"];
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
            style={{ background: colors[i % colors.length] }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: dx, y: dy, opacity: 0, scale: 0.55 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          />
        );
      })}
    </span>
  );
}