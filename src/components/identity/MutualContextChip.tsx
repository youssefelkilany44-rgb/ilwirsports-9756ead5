/**
 * MutualContextChip — premium inline badge surfacing the brotherhood
 * signal between viewer + target player. Renders nothing when there's
 * no signal (zero mutuals, not a friend).
 *
 * Used in: session participant rows, DM headers, chat search results.
 */
import { Users2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MutualContext } from "@/lib/mutual-context.functions";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  ctx: MutualContext | undefined | null;
  variant?: "compact" | "row";
  className?: string;
};

export function MutualContextChip({ ctx, variant = "compact", className }: Props) {
  if (!ctx) return null;
  const { sessions_together, shared_clubs, is_friend } = ctx;
  if (!is_friend && !sessions_together && !shared_clubs) return null;

  if (variant === "compact") {
    // Single small pill — pick strongest signal
    const label = is_friend
      ? "Friend"
      : sessions_together > 0
        ? `${sessions_together}× together`
        : `${shared_clubs} shared club${shared_clubs > 1 ? "s" : ""}`;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.15em] text-emerald-glow",
          className,
        )}
        title={[
          is_friend && "Friend",
          sessions_together && `${sessions_together} sessions together`,
          shared_clubs && `${shared_clubs} shared club${shared_clubs > 1 ? "s" : ""}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        {is_friend ? <DiamondIcon className="h-2.5 w-2.5" /> : <Users2 className="h-2.5 w-2.5" />}
        {label}
      </span>
    );
  }

  // Row variant — full breakdown
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {is_friend && (
        <span className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-gold">
          <DiamondIcon className="h-3 w-3" /> Friend
        </span>
      )}
      {sessions_together > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-emerald-glow">
          {sessions_together}× together
        </span>
      )}
      {shared_clubs > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-pearl/90">
          <Users2 className="h-3 w-3" /> {shared_clubs} shared
        </span>
      )}
    </div>
  );
}
