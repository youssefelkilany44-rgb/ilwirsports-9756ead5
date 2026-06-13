/**
 * LIVE leaderboard indicator — pure-metal gold with a soft breathing
 * diamond-glint shimmer. Static gold when reduced-motion is active.
 *
 * Read-only presentation. Replaces the old "Updated N min ago" line —
 * the signed-in user's own row is recomputed live client-side, and the
 * snapshot refresh runs every ~5 min, so the indicator reads LIVE.
 */
import { Radio } from "lucide-react";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { cn } from "@/lib/utils";

export function LiveBadge({ className }: { className?: string }) {
  const { reduced } = useMotionPreference();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.22em]",
        className,
      )}
      aria-label="Live leaderboard"
    >
      <Radio
        className={cn(
          "h-3 w-3 text-gold",
          !reduced && "animate-pulse",
        )}
        aria-hidden
      />
      <span
        className={cn(
          "bg-gradient-to-r from-[#FFE07A] via-[#FFC542] to-[#B8860B] bg-clip-text text-transparent",
          !reduced && "ilwir-live-shimmer",
        )}
      >
        Live
      </span>
    </span>
  );
}
