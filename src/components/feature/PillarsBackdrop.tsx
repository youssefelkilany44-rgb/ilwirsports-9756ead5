/**
 * 5 Pillars of ILWIR — static-premium backdrop.
 *
 * Previously: 5 drifting metallic pillars with infinite shine sweeps,
 * holographic ribbons, energy sparks, and a pulsing thunder beam. That alone
 * pushed dozens of GPU layers and Framer animations on every screen.
 *
 * Now: pure CSS — stadium ambient lighting + cinematic vignette. No motion,
 * no per-pillar Framer tree, no compositor churn. Same visual mood (deep
 * emerald top-left → gold bottom-right wash) without the cost.
 *
 * Decorative only · pointer-events-none · fixed z-0.
 */
export function PillarsBackdrop() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ contain: "strict" }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(70vmax_50vmax_at_12%_8%,color-mix(in_oklab,var(--emerald-glow)_10%,transparent),transparent_60%),radial-gradient(60vmax_45vmax_at_88%_92%,color-mix(in_oklab,var(--gold)_8%,transparent),transparent_60%)]" />
      <div
        className="absolute -top-24 left-1/2 h-[55vh] w-[140vw] -translate-x-1/2 blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, color-mix(in oklab, var(--emerald-glow) 10%, transparent), transparent 70%)",
        }}
      />
      <div className="pillars-vignette-dark absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_38%,color-mix(in_oklab,var(--onyx)_72%,transparent)_100%)]" />
    </div>
  );
}
