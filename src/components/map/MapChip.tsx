import { cn } from "@/lib/utils";

/**
 * R148 — Dual-theme frosted glass filter chip for the Discovery Map HUD.
 * High-contrast in both Day (frosted alabaster + dark ink) and Night (obsidian + pearl).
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
        "inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-[11px] font-semibold uppercase tracking-[0.14em] shadow-sm backdrop-blur-md transition active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow",
        active
          ? "border-emerald-core bg-emerald-core text-primary-foreground"
          : "border-border bg-card/95 text-pearl hover:border-emerald-core/50",
      )}
    >
      {label}
    </button>
  );
}
