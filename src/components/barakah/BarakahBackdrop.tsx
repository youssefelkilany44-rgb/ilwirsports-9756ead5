import { useApp } from "@/lib/store";

/**
 * Ambient layer rendered behind app content when Barakah Mode is on.
 *
 * Static-premium pass: previously rendered 18 continuously-floating particles
 * via the `ilwir-float` keyframe. That kept the compositor + JS thread busy at
 * all times, contributed to tab-switch jank and dropped frames, and made every
 * screen feel "loaded". The new implementation keeps the luxurious emerald +
 * gold wash but renders it as two static radial-gradient layers — zero
 * animation, zero per-frame cost. Fixed, pointer-events-none.
 */
export function BarakahBackdrop() {
  const barakah = useApp((s) => s.barakah);
  if (!barakah) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ background: "var(--gradient-barakah)" }}
    >
      {/* Static crystal shimmer (top) */}
      <div
        className="absolute -top-40 left-1/2 h-[60vh] w-[140vw] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, oklch(0.78 0.17 156 / 0.16), transparent 70%)",
        }}
      />
      {/* Static gold reflection (bottom) */}
      <div
        className="absolute bottom-0 right-0 h-[40vh] w-[80vw] blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.10), transparent 70%)",
        }}
      />
    </div>
  );
}
