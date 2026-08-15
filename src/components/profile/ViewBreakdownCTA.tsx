/**
 * ViewBreakdownCTA — premium 3D button with reduced-motion-safe breathing glow.
 * Use on profile hero / stat sections to reveal detailed reputation breakdown.
 */
import { motion, useReducedMotion } from "framer-motion";
import { ChevronRight, Radar } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type Props = {
  onClick?: () => void;
  label?: string;
  hint?: string;
  className?: string;
};

export function ViewBreakdownCTA({
  onClick,
  label = "View breakdown",
  hint = "Tap to see how your reputation is scored",
  className,
}: Props) {
  const { t } = useI18n();
  const resolvedLabel = label === "View breakdown" ? t("profile.reputation.viewBreakdown") : label;
  const resolvedHint = hint === "Tap to see how your reputation is scored" ? t("profile.reputation.viewBreakdownHint") : hint;
  const rm = useReducedMotion();
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileTap={{ scale: 0.98, y: 1 }}
      className={cn(
        "group relative flex w-full items-center justify-between overflow-hidden rounded-2xl border border-emerald-glow/30 bg-gradient-to-b from-card/85 via-card/60 to-card/30 px-5 py-4 text-left shadow-[0_14px_36px_-18px_rgba(52,211,153,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
        className,
      )}
      aria-label={resolvedHint ? `${resolvedLabel} — ${resolvedHint}` : resolvedLabel}
    >
      {/* breathing glow — static when reduced motion */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute -inset-8 rounded-full bg-emerald-glow/10 blur-2xl"
        initial={{ opacity: 0.35 }}
        animate={rm ? { opacity: 0.35 } : { opacity: [0.25, 0.55, 0.25] }}
        transition={rm ? undefined : { duration: 3.6, repeat: 0, ease: "easeInOut" }}
      />
      <span className="relative z-10 flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-glow/30 bg-emerald-500/10 text-emerald-glow">
          <Radar className="h-4 w-4" />
        </span>
        <span className="min-w-0">
          <span className="block font-display text-sm font-bold uppercase tracking-[0.16em] text-pearl">
            {resolvedLabel}
          </span>
          {resolvedHint && <span className="mt-0.5 block text-[11px] text-mist">{resolvedHint}</span>}
        </span>
      </span>
      <ChevronRight className="relative z-10 h-4 w-4 shrink-0 text-emerald-glow transition-transform group-hover:translate-x-0.5" />
    </motion.button>
  );
}
