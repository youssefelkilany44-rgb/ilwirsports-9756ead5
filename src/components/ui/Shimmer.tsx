/**
 * Shimmer — static skeleton tint overlay.
 *
 * Static-premium pass: the previous implementation ran a per-skeleton-row
 * Framer Motion animation translating a gradient sheen across the surface,
 * which on long lists meant dozens of simultaneous animations during data
 * loads. The new implementation renders a single static, low-opacity tinted
 * block — visually it still reads as "loading" thanks to the surrounding
 * skeleton blocks, but it costs nothing per frame.
 */
export function Shimmer({
  className,
  tint = 12,
}: {
  /** Optional delay (no-op now; kept for API compatibility). */
  delay?: number;
  className?: string;
  /** Emerald glow tint percentage in the gradient. */
  tint?: number;
}) {
  const bg = `linear-gradient(110deg, transparent 30%, color-mix(in oklab, var(--emerald-glow) ${tint}%, transparent) 50%, transparent 70%)`;
  return (
    <div
      aria-hidden
      data-shimmer="static"
      className={"pointer-events-none absolute inset-0 z-10 opacity-30 " + (className ?? "")}
      style={{ background: bg, filter: "blur(6px)" }}
    />
  );
}
