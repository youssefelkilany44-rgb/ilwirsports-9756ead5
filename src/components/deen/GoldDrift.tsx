/**
 * GoldDrift — calm gold-tinted ambient particles for the Deen tab hero.
 * Slower / sparser than BarakahBackdrop. Decorative, pointer-events-none.
 */
import { useMemo } from "react";

export function GoldDrift({ count = 14 }: { count?: number }) {
  const particles = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 2 + Math.random() * 3,
        delay: Math.random() * 10,
        duration: 22 + Math.random() * 16,
        tx: (Math.random() - 0.5) * 30,
        opacity: 0.25 + Math.random() * 0.4,
      })),
    [count],
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Soft gold halo */}
      <div
        className="absolute -top-24 left-1/2 h-56 w-[120%] -translate-x-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(closest-side, oklch(0.78 0.12 82 / 0.16), transparent 70%)" }}
      />
      {particles.map((p) => (
        <span
          key={p.id}
          className="absolute bottom-[-20px] rounded-full"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            background: "var(--gold-soft)",
            boxShadow: "0 0 10px var(--gold)",
            // @ts-expect-error css var
            "--tx": `${p.tx}px`,
            animation: `ilwir-float ${p.duration}s linear ${p.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
}
