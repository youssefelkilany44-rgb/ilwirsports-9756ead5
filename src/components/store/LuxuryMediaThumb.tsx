import { ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { isSupabaseStorageUrl, preferStaticWebp, transformSupabaseImage } from "@/lib/img";

/**
 * Thumbs render at 48-80 CSS px but callers pass the catalog URL, which for
 * Supabase-hosted art is the full original (hundreds of KB per cart line) and
 * for bundled /store art the ~2.5MB PNG. Serve a right-sized rendition:
 * 160w covers the 80px lg size at DPR-2; local PNGs swap to their verified
 * .webp sibling. Signed/private-bucket URLs never match the public pattern
 * and pass through untouched.
 */
function thumbOptimizedSrc(src: string): string {
  if (isSupabaseStorageUrl(src)) {
    return transformSupabaseImage(src, { width: 160, quality: 72, resize: "contain" });
  }
  return preferStaticWebp(src);
}

export interface LuxuryMediaThumbProps {
  src?: string | null;
  alt: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  badge?: string | number | null;
  active?: boolean;
  /**
   * "photo" (default): edge-to-edge full-bleed product photography merged with
   *   a subtle obsidian edge vignette + glass inner rim (zero dark padding gap).
   * "transparent_emblem": sculpted studio radial spotlight pedestal for
   *   alpha-transparent PNG emblems (e.g. XP boost crests & digital badges).
   */
  surfaceVariant?: "photo" | "transparent_emblem" | "auto";
}

const SIZE_CLASSES: Record<NonNullable<LuxuryMediaThumbProps["size"]>, string> = {
  sm: "h-12 w-12 rounded-xl",
  md: "h-16 w-16 rounded-xl",
  lg: "h-20 w-20 rounded-2xl",
};

function isTransparentEmblemUrl(src?: string | null): boolean {
  if (!src) return false;
  return /\/icon-(?:192|512|1024)(?:\.display)?\.(?:png|webp)(?:\?|$)/i.test(src);
}

/**
 * Seamless luxury thumbnail for storefront, cart, and checkout imagery.
 * Product photos bleed edge-to-edge into the rounded gold-rimmed frame with an
 * obsidian edge vignette so photo and container read as one crafted object.
 * Alpha-transparent PNG crests (such as XP Boost emblems) render on a radial
 * obsidian-gold studio pedestal with zero hard black square box.
 */
export function LuxuryMediaThumb({
  src,
  alt,
  size = "lg",
  className,
  badge,
  active = false,
  surfaceVariant = "auto",
}: LuxuryMediaThumbProps) {
  const resolvedVariant =
    surfaceVariant === "auto"
      ? isTransparentEmblemUrl(src)
        ? "transparent_emblem"
        : "photo"
      : surfaceVariant;

  const isEmblem = resolvedVariant === "transparent_emblem";

  return (
    <div
      data-thumb-surface={resolvedVariant}
      className={cn(
        "relative shrink-0 overflow-hidden border transition-all",
        isEmblem
          ? "bg-[radial-gradient(circle_at_50%_42%,rgba(212,175,55,0.22),rgba(16,185,129,0.10)_42%,rgba(10,14,13,0.96)_78%)]"
          : "bg-onyx",
        active
          ? "border-gold/80 ring-2 ring-gold/40 shadow-[0_0_20px_rgba(212,175,55,0.24)]"
          : "border-gold/30 ring-1 ring-white/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.32)]",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {src ? (
        <>
          <img
            src={thumbOptimizedSrc(src)}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={cn(
              "h-full w-full transition-transform duration-300",
              isEmblem
                ? "object-contain p-1.5 drop-shadow-[0_4px_12px_rgba(212,175,55,0.28)]"
                : "object-cover",
            )}
          />
          {!isEmblem && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[radial-gradient(circle_at_50%_45%,transparent_54%,rgba(8,10,10,0.42)_100%)] ring-1 ring-inset ring-white/10"
            />
          )}
        </>
      ) : (
        <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_50%_30%,rgba(212,175,55,0.14),rgba(10,14,13,0.96)_74%)] text-gold/50">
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
