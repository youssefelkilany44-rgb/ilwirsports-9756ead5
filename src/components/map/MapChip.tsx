import { cn } from "@/lib/utils";

/**
 * Spec 026 T023 — a filter chip that stays legible on top of a map.
 *
 * The map under the chip is a photograph of a city: a translucent surface makes
 * the text contrast depend on the tile, so the chip uses a solid dark fill and a
 * hairline border instead. The active chip is a solid emerald fill with onyx
 * text (10.31:1) — pearl on emerald is only 1.76:1 and must never be used here.
 */
export function MapChip({
  active,
  onClick,
  label,
  ariaLabel,
}: {
  active?: boolean;
  onClick?: () => void;
  label: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      aria-label={ariaLabel ?? label}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-[11px] font-semibold uppercase tracking-[0.16em] transition active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-onyx",
        active
          ? "border-emerald-glow bg-emerald-glow text-onyx"
          : "border-white/15 bg-onyx text-pearl hover:border-white/30",
      )}
    >
      {label}
    </button>
  );
}
