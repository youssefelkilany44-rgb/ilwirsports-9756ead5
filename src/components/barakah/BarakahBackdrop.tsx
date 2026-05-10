import { useApp } from "@/lib/store";
import { useMemo } from "react";

/**
 * Ambient layer rendered behind app content when Barakah Mode is on.
 * Emerald wash + gold reflection + drifting particles. Fixed, pointer-events-none.
 */
export function BarakahBackdrop() {
  const barakah = useApp((s) => s.barakah);

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 2 + Math.random() * 4,
        delay: Math.random() * 8,
        duration: 14 + Math.random() * 12,
        tx: (Math.random() - 0.5) * 40,
        opacity: 0.3 + Math.random() * 0.5,
      })),
    []
  );

  if (!barakah) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ background: "var(--gradient-barakah)" }}
    >
      {/* Crystal shimmer top */}
      <div
        className="absolute -top-40 left-1/2 h-[60vh] w-[140vw] -translate-x-1/2 rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, oklch(0.78 0.17 156 / 0.18), transparent 70%)",
        }}
      />
      {/* Gold reflection */}
      <div
        className="absolute bottom-0 right-0 h-[40vh] w-[80vw] blur-3xl"
        style={{
          background:
            "radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.10), transparent 70%)",
        }}
      />
      {/* Particles */}
      {particles.map((p) => (
        <span
          key={p.id}
          className="absolute bottom-[-20px] rounded-full bg-emerald-glow"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            animation: `ilwir-float ${p.duration}s linear ${p.delay}s infinite`,
            // @ts-expect-error css var
            "--tx": `${p.tx}px`,
            background: "var(--emerald-glow)",
            boxShadow: "0 0 10px var(--emerald-glow)",
          }}
        />
      ))}
    </div>
  );
}
