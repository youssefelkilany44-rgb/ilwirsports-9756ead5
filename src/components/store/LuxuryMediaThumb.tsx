import { ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LuxuryMediaThumbProps {
  src?: string | null;
  alt: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  badge?: string | number | null;
  active?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<LuxuryMediaThumbProps["size"]>, string> = {
  sm: "h-12 w-12 rounded-xl",
  md: "h-16 w-16 rounded-xl",
  lg: "h-20 w-20 rounded-2xl",
};

/**
 * Gold-framed obsidian studio thumbnail for storefront variant, package,
 * cart, and checkout item imagery. Uses `object-contain` so kits and
 * packages are never harshly cropped.
 */
export function LuxuryMediaThumb({
  src,
  alt,
  size = "lg",
  className,
  badge,
  active = false,
}: LuxuryMediaThumbProps) {
  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden border transition-all",
        "bg-[radial-gradient(circle_at_50%_30%,rgba(212,175,55,0.14),rgba(10,14,13,0.96)_74%)]",
        active
          ? "border-gold/80 ring-2 ring-gold/40 shadow-[0_0_20px_rgba(212,175,55,0.22)]"
          : "border-gold/30 ring-1 ring-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain p-1.5"
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-gold/50">
          <ShoppingBag className="h-5 w-5" />
        </div>
      )}
      {badge !== undefined && badge !== null && (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-br from-gold to-amber-400 px-1 text-center font-mono text-[10px] font-bold tabular-nums text-onyx ring-2 ring-card">
          {badge}
        </span>
      )}
    </div>
  );
}
