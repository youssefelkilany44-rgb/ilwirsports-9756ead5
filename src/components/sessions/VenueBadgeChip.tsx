import type { ReactNode } from "react";
import { Flame, Heart, Pin, Star, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { venueBadgeLabel, type VenueBadgeKind } from "@/lib/venues-utils";

/**
 * Tiny chip that surfaces a venue's reputation on session cards and venue rows.
 * Pass the kind returned by `classifyVenueBadge(...)` from `venues-utils`.
 */
export function VenueBadgeChip({
  kind,
  className,
}: {
  kind: VenueBadgeKind;
  className?: string;
}) {
  if (!kind) return null;
  const label = venueBadgeLabel(kind);
  if (!label) return null;

  const styles: Record<Exclude<VenueBadgeKind, null>, { icon: JSX.Element; cls: string }> = {
    trending: {
      icon: <Flame className="h-2.5 w-2.5" />,
      cls: "bg-orange-500/15 text-orange-300 ring-orange-400/30",
    },
    popular: {
      icon: <TrendingUp className="h-2.5 w-2.5" />,
      cls: "bg-emerald-core/15 text-emerald-core ring-emerald-core/30",
    },
    featured: {
      icon: <Star className="h-2.5 w-2.5" />,
      cls: "bg-amber-400/15 text-amber-300 ring-amber-300/30",
    },
    community: {
      icon: <Heart className="h-2.5 w-2.5" />,
      cls: "bg-rose-500/15 text-rose-300 ring-rose-400/30",
    },
    host: {
      icon: <Pin className="h-2.5 w-2.5" />,
      cls: "bg-amber-300/10 text-amber-200 ring-amber-300/25",
    },
  };
  const s = styles[kind];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ring-1",
        s.cls,
        className,
      )}
      aria-label={`Venue badge: ${label}`}
    >
      {s.icon}
      {label}
    </span>
  );
}
