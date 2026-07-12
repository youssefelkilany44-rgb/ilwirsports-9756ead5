/**
 * GoldDrift — static gold halo for the Deen tab hero.
 *
 * Static-premium pass: dropped the drifting particle field (was 14 animated
 * spans on every Deen-tab mount). Keeps the soft gold halo for the same
 * luxurious feel at zero per-frame cost.
 */
export function GoldDrift(_props: { count?: number } = {}) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute -top-24 left-1/2 h-56 w-[120%] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background: "radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.16), transparent 70%)",
        }}
      />
    </div>
  );
}
